package com.kuntradio.app

import com.kuntradio.app.update.AppUpdater
import org.junit.Assert.assertEquals
import org.junit.Test

class UpdateRepoTest {
    @Test fun blankOrMissingUsesTheDefault() {
        assertEquals("fleet4302/kbel-fm", AppUpdater.resolveGithubRepo(null))
        assertEquals("fleet4302/kbel-fm", AppUpdater.resolveGithubRepo("  "))
    }

    @Test fun preRenameDefaultMovesToTheNewName() {
        assertEquals("fleet4302/kbel-fm", AppUpdater.resolveGithubRepo("fleet4302/kunt-fm"))
        assertEquals("fleet4302/kbel-fm", AppUpdater.resolveGithubRepo(" Fleet4302/KUNT-FM "))
    }

    @Test fun aCustomRepoIsKept() {
        assertEquals("someone/fork", AppUpdater.resolveGithubRepo("someone/fork"))
    }
}
