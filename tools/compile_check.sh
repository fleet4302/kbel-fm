#!/usr/bin/env bash
# Sandbox compile check for KUNT FM (no Gradle / Android SDK needed).
# Usage: bash tools/compile_check.sh [--test] [--extra-src <dir>]
# Prints COMPILE_OK (and with --test, TESTS_OK <n>); on failure prints
# COMPILE_FAIL / TESTS_FAIL and exits non-zero. --test also runs tools/tests/*.test.js with node
# (one "node: <n> tests passed" line before TESTS_OK; <n> in TESTS_OK is the JUnit count).
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CP_DIR=/home/claude/kf_classpath
BUILD=/home/claude/kf_build
KC_LOCAL=/home/claude/kotlinc
KC_TMP=/tmp/kc/kotlinc
KC_VER=2.0.21
RUN_TESTS=0; EXTRA_SRC=""
while [ $# -gt 0 ]; do
  case "$1" in
    --test) RUN_TESTS=1;;
    --extra-src) EXTRA_SRC="$2"; shift;;
    *) echo "unknown option $1"; exit 2;;
  esac; shift
done
fail() { echo "$1"; echo "${2:-COMPILE_FAIL}"; exit 1; }

# --- locate tools ---
if [ -x "$KC_LOCAL/bin/kotlinc" ]; then KOTLINC="$KC_LOCAL/bin/kotlinc"
elif [ -x "$KC_TMP/bin/kotlinc" ]; then KOTLINC="$KC_TMP/bin/kotlinc"
else
  echo "kotlinc missing; downloading $KC_VER to $KC_LOCAL ..."
  T="$(mktemp -d)"
  if curl -fsSL -o "$T/kc.zip" "https://github.com/JetBrains/kotlin/releases/download/v$KC_VER/kotlin-compiler-$KC_VER.zip" \
     && (cd "$T" && unzip -q kc.zip) && [ -x "$T/kotlinc/bin/kotlinc" ]; then
    rm -rf "$KC_LOCAL"; mv "$T/kotlinc" "$KC_LOCAL"; KOTLINC="$KC_LOCAL/bin/kotlinc"
  else fail "MISSING: kotlinc $KC_VER (looked in $KC_LOCAL, $KC_TMP; download from GitHub failed)"; fi
fi
[ -d "$CP_DIR/main" ] || fail "MISSING: classpath dir $CP_DIR (main/ test/ testrt/ boot/ plugin/)"
for d in main test testrt boot plugin; do [ -d "$CP_DIR/$d" ] || fail "MISSING: $CP_DIR/$d"; done
PLUGIN="$(ls "$CP_DIR"/plugin/*kotlin-compose-compiler-plugin-embeddable-*.jar 2>/dev/null | head -1)"
[ -n "$PLUGIN" ] || fail "MISSING: compose compiler plugin jar in $CP_DIR/plugin"
# The Gradle "embeddable" compose plugin references shaded com.intellij classes; the plain kotlinc
# distribution is unshaded, so relocate the plugin once into the build dir.
mkdir -p "$BUILD"
# Cache keyed on a hash of the source jar + the relocation script; written to a temp name then renamed
# (atomic), so concurrent runs never see a half-written jar.
HASH="$(cat "$PLUGIN" "$ROOT/tools/_relocate_plugin.py" | sha256sum | cut -c1-16)"
RELOC="$BUILD/compose-plugin-unshaded-$HASH.jar"
if [ ! -f "$RELOC" ]; then
  TMPJ="$RELOC.tmp.$$"
  python3 -I "$ROOT/tools/_relocate_plugin.py" "$PLUGIN" "$TMPJ" && mv -f "$TMPJ" "$RELOC" || { rm -f "$TMPJ"; fail "plugin relocation failed"; }
fi
PLUGIN="$RELOC"
# Per-run scratch dir (classes, stubs, logs) so concurrent runs do not collide.
RUN="$BUILD/run.$$"
trap 'rm -rf "$RUN"' EXIT
ANDROID_JAR="$(ls "$CP_DIR"/boot/*android*.jar 2>/dev/null | grep -v lambda | head -1)"
[ -n "$ANDROID_JAR" ] || fail "MISSING: android.jar in $CP_DIR/boot"
join() { ls "$1"/*.jar | tr '\n' ':'; }
MAIN_CP="$ANDROID_JAR:$(join "$CP_DIR/main")"
TEST_CP="$RUN/classes:$ANDROID_JAR:$(join "$CP_DIR/main"):$(join "$CP_DIR/test")"
RT_CP="$RUN/test-classes:$RUN/classes:$(join "$CP_DIR/testrt"):$(join "$CP_DIR/main"):$ANDROID_JAR"

SRC="$ROOT/app/src/main/java"; TSRC="$ROOT/app/src/test/java"; RES="$ROOT/app/src/main/res"
mkdir -p "$RUN/classes" "$RUN/test-classes" "$RUN/stubs"

# --- resource verification + R stub ---
ALLOW="$ROOT/tools/compile_check_known_pc_resources.txt"
python3 -I - "$ROOT" "$RUN/stubs" "$ALLOW" "$EXTRA_SRC" <<'PY'
import re, sys, glob, os
root, stubs, allow, extra = sys.argv[1:5]
res = os.path.join(root, "app/src/main/res")
refs = set()
pat = re.compile(r'(?<![\w.])R\.(drawable|font|raw|string|mipmap|xml|color|id|layout|array|dimen|style|anim|plurals|bool|integer|menu|attr|animator|interpolator|navigation|styleable)\.(\w+)')
dirs = [os.path.join(root, "app/src/main/java"), os.path.join(root, "app/src/test/java")] + ([extra] if extra else [])
for d in dirs:
    for p in glob.glob(os.path.join(d, "**/*.kt"), recursive=True):
        for m in pat.finditer(open(p, encoding="utf-8").read()):
            refs.add((m.group(1), m.group(2)))
known = set()
if os.path.exists(allow):
    for l in open(allow):
        l = l.split('#')[0].strip()
        if l: known.add(tuple(l.split('/', 1)))
decl = {t: set() for t in ("string","plurals","color","dimen","style","bool","integer","array")}  # R type -> names declared in res/values*/*.xml
tags = {"string": "string", "plurals": "plurals", "color": "color", "dimen": "dimen", "style": "style",
        "bool": "bool", "integer": "integer", "array": "array|string-array|integer-array"}
for p in glob.glob(os.path.join(res, "values*/*.xml")):
    txt = open(p, encoding="utf-8").read()
    for t, tg in tags.items():
        decl.setdefault(t, set()).update(re.findall(r'<(?:%s)\s+name="([\w.]+)"' % tg, txt))
file_types = ("raw", "font", "xml", "layout", "anim", "menu", "animator", "interpolator", "navigation", "drawable", "mipmap")
missing = []
for t, n in sorted(refs):
    if (t, n) in known: continue
    if t in tags: ok = n.replace("_", ".") in decl[t] or n in decl[t]
    elif t in file_types:
        # each type is satisfied only by its own directories (drawable* is NOT satisfied by mipmap*)
        ok = bool(glob.glob(os.path.join(res, t + "*", n + ".*")))
        if t == "drawable" and not ok:  # values-declared drawables are rare; only <drawable name=..> counts
            ok = any(re.search(r'<drawable\s+name="%s"' % re.escape(n), open(q, encoding="utf-8").read()) for q in glob.glob(os.path.join(res, "values*/*.xml")))
    else:
        print(f"UNVERIFIED_R_TYPE R.{t}.{n}"); missing.append((t, n)); continue
    if not ok: missing.append((t, n))
for t, n in missing:
    if t in tags or t in file_types: print(f"MISSING_RESOURCE R.{t}.{n}")
by = {}
for t, n in refs: by.setdefault(t, set()).add(n)
with open(os.path.join(stubs, "R.java"), "w") as f:
    f.write("package com.kuntradio.app;\npublic final class R {\n")
    for t, ns in sorted(by.items()):
        f.write(f"  public static final class {t} {{\n")
        for i, n in enumerate(sorted(ns)): f.write(f"    public static final int {n} = {0x7f000000 + i + 1};\n")
        f.write("  }\n")
    f.write("}\n")
with open(os.path.join(stubs, "BuildConfig.java"), "w") as f:
    f.write('package com.kuntradio.app;\npublic final class BuildConfig {\n  public static final String VERSION_NAME = "0.0.0-check";\n  public static final int VERSION_CODE = 1;\n  public static final boolean DEBUG = true;\n  public static final String APPLICATION_ID = "com.kuntradio.app";\n}\n')
sys.exit(1 if missing else 0)
PY
[ $? -eq 0 ] || fail "Resource check failed (add PC-only ones to tools/compile_check_known_pc_resources.txt if they exist on the PC)"

# --- compile main ---
LOG="$RUN/kotlinc_main.log"
SRCS=("$SRC" "$RUN/stubs")
[ -n "$EXTRA_SRC" ] && SRCS+=("$EXTRA_SRC")
NFILES=$(find "$SRC" ${EXTRA_SRC:+"$EXTRA_SRC"} -name '*.kt' | wc -l)
export JAVA_TOOL_OPTIONS=""; export _JAVA_OPTIONS=""
"$KOTLINC" -no-reflect -jvm-target 17 -Xplugin="$PLUGIN" -Xjava-source-roots="$RUN/stubs" \
  -cp "$MAIN_CP" -d "$RUN/classes" "${SRCS[@]:0:1}" ${EXTRA_SRC:+"$EXTRA_SRC"} "$RUN/stubs/R.java" "$RUN/stubs/BuildConfig.java" >"$LOG" 2>&1
RC=$?
if [ $RC -ne 0 ]; then grep -vE '^(warning:|w: )|Picked up' "$LOG" | head -80; echo "COMPILE_FAIL"; exit 1; fi
echo "main: $NFILES Kotlin files, $(grep -cE '^(warning:|w: )' "$LOG") warnings"
if [ $RUN_TESTS -eq 0 ]; then echo COMPILE_OK; exit 0; fi

# --- compile + run tests ---
TLOG="$RUN/kotlinc_test.log"
"$KOTLINC" -no-reflect -jvm-target 17 -Xplugin="$PLUGIN" -Xfriend-paths="$RUN/classes" -cp "$TEST_CP" -d "$RUN/test-classes" -nowarn "$TSRC" >"$TLOG" 2>&1
if [ $? -ne 0 ]; then grep -vE 'Picked up' "$TLOG" | head -80; echo "COMPILE_FAIL"; exit 1; fi
echo COMPILE_OK
TESTS=$(cd "$RUN/test-classes" && find . -name '*Test.class' | sed 's|^\./||; s|\.class$||; s|/|.|g' | sort)
[ -n "$TESTS" ] || fail "no *Test classes found" TESTS_FAIL
OUT="$RUN/junit.log"
java -cp "$RT_CP" org.junit.runner.JUnitCore $TESTS >"$OUT" 2>&1
JRC=$?
if [ $JRC -ne 0 ]; then grep -v 'Picked up' "$OUT" | head -120; echo TESTS_FAIL; exit 1; fi
N=$(grep -oE 'OK \(([0-9]+) tests?\)' "$OUT" | grep -oE '[0-9]+')

# --- node tests (worlds engine: pacing, quality tiers, theme resolution, intro timeline) ---
# Their result is one extra line; TESTS_OK <n> stays the JUnit count. A failure is TESTS_FAIL.
if command -v node >/dev/null 2>&1; then
  NPASS=0
  for T in "$ROOT"/tools/tests/*.test.js; do
    NLOG="$RUN/node_$(basename "$T").log"
    if ! node "$T" >"$NLOG" 2>&1; then tail -40 "$NLOG"; echo "node test failed: $(basename "$T")"; echo TESTS_FAIL; exit 1; fi
    P=$(grep -oE '^[0-9]+ passed' "$NLOG" | grep -oE '[0-9]+' | tail -1)
    [ -n "$P" ] || { tail -40 "$NLOG"; echo "node test printed no '<n> passed' line: $(basename "$T")"; echo TESTS_FAIL; exit 1; }
    NPASS=$((NPASS + P))
  done
  echo "node: $NPASS tests passed"
else
  echo "node: not installed, worlds engine tests skipped"
fi
echo "TESTS_OK $N"
