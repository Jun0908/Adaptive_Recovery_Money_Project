package org.xrpl.bluetoothdemo

import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.EOFException
import java.io.FilterInputStream

class PaymentTest {
    private val sender = "rBBGfiQ5sYFYuZsa4mP7jmF8sVPohk77R3"
    private val destination = "rf4sAFRmn1EUGx1SFpCrUL4icyrkqveEqu"
    private val blob = "0001AB"
    private val hash = PaymentMessage.hashBlob(blob)

    private fun envelope() = JSONObject()
        .put("version", 1)
        .put("network", "xrpl-testnet")
        .put("type", "signed-payment")
        .put("sender", sender)
        .put("destination", destination)
        .put("amountDrops", ONE_XRP)
        .put("lastLedgerSequence", 500)
        .put("hash", hash)
        .put("txBlob", blob)

    private fun parse(json: JSONObject = envelope()) = PaymentMessage.parse(json.toString().toByteArray())

    @Test
    fun importsValidEnvelopeAndRejectsModifiedBlobOrNetwork() {
        assertEquals(hash, parse().hash)
        assertThrows(IllegalArgumentException::class.java) { parse(envelope().put("txBlob", "0002AB")) }
        assertThrows(IllegalArgumentException::class.java) { parse(envelope().put("txBlob", "Q")) }
        assertThrows(IllegalArgumentException::class.java) { parse(envelope().put("network", "mainnet")) }
        assertThrows(IllegalArgumentException::class.java) { parse(envelope().put("amountDrops", 1000000)) }
        assertThrows(Exception::class.java) { PaymentMessage.parse("{".toByteArray()) }
        assertThrows(IllegalArgumentException::class.java) {
            PaymentMessage.parse((envelope().toString() + "{}").toByteArray())
        }
    }

    @Test
    fun readsFrameFromFragmentedStream() {
        val data = envelope().toString().toByteArray()
        val bytes = ByteArrayOutputStream()
        Frames.write(DataOutputStream(bytes), data)
        val oneByteAtATime = object : FilterInputStream(ByteArrayInputStream(bytes.toByteArray())) {
            override fun read(buffer: ByteArray, offset: Int, length: Int): Int =
                super.read(buffer, offset, minOf(length, 1))
        }
        assertArrayEquals(data, Frames.read(DataInputStream(oneByteAtATime)))
    }

    @Test
    fun rejectsTruncatedAndOversizedFrames() {
        fun frame(size: Int) = DataInputStream(ByteArrayInputStream(
            ByteArrayOutputStream().also {
                DataOutputStream(it).writeInt(size)
                it.write(1)
            }.toByteArray(),
        ))
        assertThrows(EOFException::class.java) { Frames.read(frame(2)) }
        assertThrows(IllegalArgumentException::class.java) { Frames.read(frame(-1)) }
        assertThrows(IllegalArgumentException::class.java) { Frames.read(frame(MAX_MESSAGE + 1)) }
    }

    @Test
    fun distinguishesPendingValidatedFailedAndMismatchedSettlement() {
        val tx = JSONObject().put("TransactionType", "Payment").put("Account", sender)
            .put("Destination", destination).put("DeliverMax", ONE_XRP)
        val meta = JSONObject().put("TransactionResult", "tesSUCCESS").put("delivered_amount", ONE_XRP)
        val ledger = JSONObject().put("validated", false).put("hash", hash).put("tx_json", tx).put("meta", meta)
        val message = parse()
        assertNull(XrplClient.evaluate(ledger, message))
        ledger.put("validated", true)
        assertEquals(PaymentStatus.VALIDATED, XrplClient.evaluate(ledger, message)?.status)
        meta.put("delivered_amount", "1")
        assertEquals(PaymentStatus.REVIEW, XrplClient.evaluate(ledger, message)?.status)
        meta.put("delivered_amount", ONE_XRP)
        tx.put("Destination", sender)
        assertEquals(PaymentStatus.REVIEW, XrplClient.evaluate(ledger, message)?.status)
        tx.put("Destination", destination)
        meta.put("TransactionResult", "tecPATH_DRY")
        assertEquals(PaymentStatus.FAILED, XrplClient.evaluate(ledger, message)?.status)
    }
}
