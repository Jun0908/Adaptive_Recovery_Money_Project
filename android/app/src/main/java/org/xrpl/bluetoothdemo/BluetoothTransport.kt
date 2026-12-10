package org.xrpl.bluetoothdemo

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import java.io.Closeable
import java.io.DataInputStream
import java.io.DataOutputStream
import java.util.UUID

internal object Frames {
    fun read(input: DataInputStream): ByteArray {
        val size = input.readInt()
        require(size in 1..MAX_MESSAGE) { "Bluetoothデータの長さが範囲外です" }
        return ByteArray(size).also(input::readFully)
    }

    fun write(output: DataOutputStream, data: ByteArray) {
        require(data.size in 1..MAX_MESSAGE)
        output.writeInt(data.size)
        output.write(data)
        output.flush()
    }
}

@SuppressLint("MissingPermission") // The caller checks BLUETOOTH_CONNECT before starting.
internal class BluetoothTransport : Closeable {
    private val lock = Any()
    private val writeLock = Any()
    private var closed = false
    private var server: BluetoothServerSocket? = null
    private var socket: BluetoothSocket? = null

    fun accept(adapter: BluetoothAdapter) {
        val listener = synchronized(lock) {
            check(!closed)
            adapter.listenUsingRfcommWithServiceRecord("XRPL Bluetooth Payment", SERVICE_ID)
                .also { server = it }
        }
        listener.use {
            val connected = it.accept()
            synchronized(lock) {
                if (closed) {
                    connected.close()
                    error("Bluetooth接続を終了しました")
                }
                socket = connected
                server = null
            }
        }
    }

    fun connect(device: BluetoothDevice) {
        val connecting = synchronized(lock) {
            check(!closed)
            device.createRfcommSocketToServiceRecord(SERVICE_ID).also { socket = it }
        }
        connecting.connect()
    }

    fun readFrames(onMessage: (ByteArray) -> Unit) {
        val connected = synchronized(lock) { checkNotNull(socket) }
        val input = DataInputStream(connected.inputStream)
        while (true) onMessage(Frames.read(input))
    }

    fun send(message: RelayMessage) = sendBytes(message.bytes)

    fun sendBytes(bytes: ByteArray) = synchronized(writeLock) {
        val connected = synchronized(lock) { checkNotNull(socket) }
        Frames.write(DataOutputStream(connected.outputStream), bytes)
    }

    override fun close() = synchronized(lock) {
        closed = true
        runCatching { server?.close() }
        runCatching { socket?.close() }
        server = null
        socket = null
    }

    private companion object {
        val SERVICE_ID: UUID = UUID.fromString("e64f1d82-1a42-4b1b-a719-a2a930e55f0a")
    }
}
