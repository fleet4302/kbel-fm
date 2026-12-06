"""Rewrite shaded 'org/jetbrains/kotlin/com/intellij/' to 'com/intellij/' in every class's constant pool,
so the kotlin-compiler-embeddable-flavoured compose plugin loads into the plain kotlinc distribution."""
import sys, zipfile, struct
OLD = b"org/jetbrains/kotlin/com/intellij/"; NEW = b"com/intellij/"
def fix(data):
    if data[:4] != b"\xca\xfe\xba\xbe": return data
    out = bytearray(data[:10]); n = struct.unpack(">H", data[8:10])[0]; p = 10; i = 1
    while i < n:
        t = data[p]
        if t == 1:
            ln = struct.unpack(">H", data[p+1:p+3])[0]; s = data[p+3:p+3+ln].replace(OLD, NEW)
            out += b"\x01" + struct.pack(">H", len(s)) + s; p += 3 + ln
        else:
            sz = {3:5,4:5,9:5,10:5,11:5,12:5,17:5,18:5,7:3,8:3,16:3,19:3,20:3,15:4,5:9,6:9}[t]
            out += data[p:p+sz]; p += sz
            if t in (5, 6): i += 1
        i += 1
    out += data[p:]; return bytes(out)
src, dst = sys.argv[1:3]
with zipfile.ZipFile(src) as zi, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zo:
    for it in zi.infolist():
        d = zi.read(it.filename)
        zo.writestr(it.filename, fix(d) if it.filename.endswith(".class") else d)
