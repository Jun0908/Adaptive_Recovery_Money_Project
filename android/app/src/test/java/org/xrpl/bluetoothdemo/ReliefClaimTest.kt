package org.xrpl.bluetoothdemo

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ReliefClaimTest {
    @Test
    fun preservesSignedBytesAndRejectsWrongNetwork() {
        val json = JSONObject().put("type", "relief-claim").put("version", 1).put("network", "xrpl-testnet")
            .put("claim_id", "a".repeat(32)).put("nonce", "b".repeat(32))
            .put("wallet", "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh")
            .put("public_key", "A".repeat(66)).put("signature", "B".repeat(128))
        val bytes = json.toString().toByteArray()
        val claim = RelayMessage.parse(bytes) as ReliefClaim
        assertEquals(json.getString("claim_id"), claim.hash)
        assertEquals(bytes.toList(), claim.bytes.toList())
        json.put("network", "xrpl-mainnet")
        assertThrows(IllegalArgumentException::class.java) {
            RelayMessage.parse(json.toString().toByteArray())
        }
    }
}
