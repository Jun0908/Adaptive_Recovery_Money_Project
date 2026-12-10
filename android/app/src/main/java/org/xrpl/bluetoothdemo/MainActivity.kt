package org.xrpl.bluetoothdemo

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.EOFException
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONObject

@SuppressLint("MissingPermission") // All Bluetooth entry points go through withBluetooth.
class MainActivity : ComponentActivity() {
    private val store by lazy { PendingStore(applicationContext) }
    private var transport: BluetoothTransport? = null
    private var permissionAction: ((BluetoothAdapter) -> Unit)? = null
    private var connection by mutableStateOf("未接続")
    private var connected by mutableStateOf(false)
    private var peers by mutableStateOf<List<Peer>>(emptyList())
    private var outgoing by mutableStateOf<RelayMessage?>(null)
    private var incoming by mutableStateOf<List<ReceivedPayment>>(emptyList())
    private var submittingHash by mutableStateOf<String?>(null)
    private var sending by mutableStateOf(false)
    private val events = mutableStateListOf<String>()
    private val deskIdentity by lazy { DeskIdentity() }
    private var deskQr by mutableStateOf<DeskQr?>(null)
    private val awaitingChallenge = AtomicReference<DeskQr?>()
    private var deskStatus by mutableStateOf("")
    private var deskEnrollment by mutableStateOf<String?>(null)

    private data class Peer(val name: String, val address: String)

    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val action = permissionAction
        permissionAction = null
        if (granted && action != null) withBluetooth(action)
        if (!granted) log("Bluetoothを使うには「付近のデバイス」の許可が必要です")
    }

    private val scanDesk = registerForActivityResult(ScanContract()) { result ->
        val text = result.contents ?: return@registerForActivityResult
        deskQr = runCatching { DeskQr.parse(text) }.getOrNull()
        deskStatus = if (deskQr == null) "受付QRが無効です。最新のQRを読み取ってください" else "唐桑配布拠点のQRを確認しました"
    }

    private fun exportDeskKey(share: Boolean) {
        lifecycleScope.launch {
            try {
                val key = withContext(Dispatchers.IO) { deskIdentity.publicKey() }
                if (share) {
                    val intent = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, key)
                    startActivity(Intent.createChooser(intent, "BlueTruthの公開鍵"))
                } else {
                    getSystemService(ClipboardManager::class.java)
                        ?.setPrimaryClip(ClipData.newPlainText("BlueTruth household public key", key))
                    deskStatus = "公開鍵をコピーしました。Macの台帳登録に貼り付けてください"
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                deskStatus = "端末の署名鍵を取得できませんでした"
            }
        }
    }

    private fun requestWater() {
        val qr = deskQr ?: return
        val active = transport ?: return
        if (qr.expiresAt <= System.currentTimeMillis() / 1000) {
            deskStatus = "受付QRの期限切れです。最新のQRを読み取ってください"
            return
        }
        awaitingChallenge.set(qr)
        deskStatus = "受取を申請しました。Macで受付結果を確認してください"
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { active.sendBytes(qr.request().toString().toByteArray()) }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                awaitingChallenge.compareAndSet(qr, null)
                deskStatus = "申請を送信できませんでした"
            }
        }
    }

    private val pickFile = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            outgoing = null
            lifecycleScope.launch {
                try {
                    outgoing = withContext(Dispatchers.IO) {
                        val input = contentResolver.openInputStream(uri) ?: error("ファイルを開けませんでした")
                        input.use { RelayMessage.read(it) }
                    }
                    log("署名済みファイルを読み込みました")
                } catch (error: CancellationException) {
                    throw error
                } catch (error: Exception) {
                    log("ファイルの読み込みに失敗しました。${error.message.orEmpty()}")
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        lifecycleScope.launch { refreshIncoming() }
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) { PaymentScreen() }
            }
        }
    }

    override fun onDestroy() {
        transport?.close()
        super.onDestroy()
    }

    private fun withBluetooth(action: (BluetoothAdapter) -> Unit) {
        if (Build.VERSION.SDK_INT >= 31 &&
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) {
            permissionAction = action
            permission.launch(Manifest.permission.BLUETOOTH_CONNECT)
            return
        }
        try {
            val adapter = getSystemService(BluetoothManager::class.java)?.adapter
            if (adapter == null || !adapter.isEnabled) {
                log("端末の設定でBluetoothをオンにしてください")
                return
            }
            action(adapter)
        } catch (_: SecurityException) {
            log("Bluetooth権限を確認してください")
        }
    }

    private fun selectPeer() = withBluetooth { adapter ->
        peers = adapter.bondedDevices.map { Peer(it.name ?: it.address, it.address) }.sortedBy { it.name }
        if (peers.isEmpty()) log("端末のBluetooth設定で相手の端末をペアリングしてください")
    }

    private fun startConnection(label: String, open: (BluetoothTransport) -> Unit) {
        transport?.close()
        awaitingChallenge.set(null)
        val active = BluetoothTransport()
        transport = active
        connected = false
        connection = label
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { open(active) }
                if (transport !== active) return@launch
                connected = true
                connection = "接続済み"
                withContext(Dispatchers.IO) {
                    active.readFrames { bytes ->
                        val deskMessage = runCatching { JSONObject(bytes.toString(Charsets.UTF_8)) }.getOrNull()
                        when (deskMessage?.optString("type")) {
                            "bluetruth-enrollment" -> {
                                launch(Dispatchers.Main) {
                                    if (transport === active) deskEnrollment = deskMessage.optString("challenge").takeIf { it.length in 1..512 }
                                }
                                return@readFrames
                            }
                            "bluetruth-challenge" -> {
                                val qr = awaitingChallenge.getAndSet(null) ?: return@readFrames
                                val proof = runCatching { deskIdentity.proof(qr, deskMessage.getString("challenge")) }.getOrNull()
                                if (proof != null) active.sendBytes(proof.toString().toByteArray())
                                else launch(Dispatchers.Main) { deskStatus = "確認コードが無効です。QRを読み直してください" }
                                return@readFrames
                            }
                            "bluetruth-status" -> {
                                awaitingChallenge.set(null)
                                launch(Dispatchers.Main) {
                                    if (transport === active) deskStatus = when (deskMessage.optString("state")) {
                                        "eligible" -> "資格を確認しました。担当者の案内をお待ちください"
                                        "inProgress" -> "担当者が引き渡しを確認中です"
                                        "delivered" -> "この給付は引き渡し済みです"
                                        else -> "受取を確認できません。最新のQRを読み取ってください"
                                    }
                                }
                                return@readFrames
                            }
                        }
                        val message = runCatching { RelayMessage.parse(bytes) }.getOrNull()
                        val received = message?.let { store.receive(it) }
                        launch(Dispatchers.Main) receivedFrame@{
                            if (transport !== active) return@receivedFrame
                            refreshIncoming()
                            log(when (received) {
                                true -> "受信済み・未決済として保存しました"
                                false -> "同じ取引は登録済みです"
                                null -> "受信したファイルの形式が不正です"
                            })
                        }
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: EOFException) {
                if (transport === active) log("Bluetooth接続が終了しました")
            } catch (error: Exception) {
                if (transport === active) log("Bluetooth通信エラー。${error.message.orEmpty()}")
            } finally {
                active.close()
                if (transport === active) disconnect()
            }
        }
    }

    private fun disconnect() {
        deskEnrollment = null
        awaitingChallenge.set(null)
        val previous = transport
        transport = null
        previous?.close()
        connected = false
        connection = "未接続"
    }

    private fun send() {
        val message = outgoing ?: return
        val active = transport ?: return
        sending = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { active.send(message) }
                log("端末に送信しました。受信端末でPendingを確認してください")
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                log("送信できませんでした。接続を確認してください")
            } finally {
                sending = false
            }
        }
    }

    private fun submit(message: RelayMessage) {
        if (submittingHash != null) return
        submittingHash = message.hash
        lifecycleScope.launch {
            try {
                val result = when (message) {
                    is PaymentMessage -> XrplClient.submitAndCheck(message)
                    is ReliefClaim -> ReliefGateway.relay(message)
                }
                withContext(Dispatchers.IO) { store.update(message, result) }
                refreshIncoming()
                log(result.detail)
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                log("結果を確認できませんでした。ネット接続を確認して再試行してください")
            } finally {
                submittingHash = null
            }
        }
    }

    private suspend fun refreshIncoming() {
        incoming = withContext(Dispatchers.IO) { store.list() }
    }

    private fun log(message: String) {
        if (events.size >= 12) events.removeAt(0)
        events.add(message)
    }

    @Composable
    private fun PaymentScreen() {
        Column(
            Modifier.safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("XRPL Bluetooth Payment", style = MaterialTheme.typography.headlineSmall)
            Text("TESTNET ONLY", color = MaterialTheme.colorScheme.primary)
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("BlueTruth · 世帯Aの物資受取", style = MaterialTheme.typography.titleMedium)
                    OutlinedButton(onClick = { exportDeskKey(false) }) { Text("初回登録用の公開鍵をコピー") }
                    TextButton(onClick = { exportDeskKey(true) }) { Text("公開鍵を共有") }
                    OutlinedButton(onClick = {
                        scanDesk.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                            .setPrompt("唐桑配布拠点のQRを読み取ってください").setBeepEnabled(false))
                    }) { Text("受付QRを読み取る") }
                    Button(onClick = ::requestWater, enabled = connected && deskQr != null) { Text("水1箱を受け取る") }
                    if (deskStatus.isNotEmpty()) Text(deskStatus)
                }
            }
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Bluetooth · $connection", style = MaterialTheme.typography.titleMedium)
                    Button(
                        onClick = {
                            withBluetooth { adapter ->
                                startConnection("受信待機中") { it.accept(adapter) }
                            }
                        },
                        enabled = transport == null && connection == "未接続",
                    ) { Text("受信待機") }
                    OutlinedButton(onClick = ::selectPeer, enabled = connection == "未接続") {
                        Text("ペアリング済み端末に接続")
                    }
                    if (connection != "未接続") TextButton(onClick = ::disconnect) { Text("切断") }
                }
            }
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("送信する取引", style = MaterialTheme.typography.titleMedium)
                    OutlinedButton(onClick = { pickFile.launch(arrayOf("application/json", "text/plain", "application/octet-stream")) }) {
                        Text("署名済みファイルを選択")
                    }
                    outgoing?.let {
                        Text(if (it is ReliefClaim) "署名済み支援請求" else "1 XRP（未検証の表示情報）")
                        TransactionDetails(it)
                    }
                    Button(onClick = ::send, enabled = connected && outgoing != null && !sending) {
                        Text("Bluetoothで送信")
                    }
                }
            }
            Text("受信した取引", style = MaterialTheme.typography.titleMedium)
            if (incoming.isEmpty()) Text("受信した取引はありません")
            for (payment in incoming) {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(payment.result.status.label)
                        Text(payment.result.detail)
                        TransactionDetails(payment.message)
                        Button(onClick = { submit(payment.message) }, enabled = submittingHash == null) {
                            Text(when {
                                submittingHash == payment.message.hash -> "確認中…"
                                payment.message is ReliefClaim -> "給付サービスに中継・結果確認"
                                else -> "XRPLに送信・結果確認"
                            })
                        }
                    }
                }
            }
            if (events.isNotEmpty()) {
                Text("ログ", style = MaterialTheme.typography.titleMedium)
                for (event in events.asReversed()) Text(event, style = MaterialTheme.typography.bodySmall)
            }
        }
        deskEnrollment?.let { challenge ->
            AlertDialog(
                onDismissRequest = { deskEnrollment = null },
                title = { Text("唐桑配布拠点にこの端末を登録") },
                text = { Text("世帯Aの台帳登録に使う確認コードへ署名します。") },
                confirmButton = {
                    TextButton(onClick = {
                        deskEnrollment = null
                        val active = transport
                        if (active != null) lifecycleScope.launch {
                            try {
                                withContext(Dispatchers.IO) {
                                    active.sendBytes(deskIdentity.enrollmentProof(challenge).toString().toByteArray())
                                }
                                deskStatus = "登録署名を送りました。受付画面で結果を確認してください"
                            } catch (error: kotlinx.coroutines.CancellationException) {
                                throw error
                            } catch (_: Exception) {
                                deskStatus = "登録の署名を送信できませんでした"
                            }
                        }
                    }) { Text("署名する") }
                },
                dismissButton = { TextButton(onClick = { deskEnrollment = null }) { Text("キャンセル") } },
            )
        }
        if (peers.isNotEmpty()) {
            AlertDialog(
                onDismissRequest = { peers = emptyList() },
                title = { Text("接続先を選択") },
                text = {
                    Column(Modifier.verticalScroll(rememberScrollState())) {
                        for (peer in peers) {
                            TextButton(onClick = {
                                peers = emptyList()
                                withBluetooth { adapter ->
                                    val device = adapter.getRemoteDevice(peer.address)
                                    startConnection("接続中") { it.connect(device) }
                                }
                            }) { Text("${peer.name}\n${peer.address}") }
                        }
                    }
                },
                confirmButton = { TextButton(onClick = { peers = emptyList() }) { Text("閉じる") } },
            )
        }
    }

    @Composable
    private fun TransactionDetails(message: RelayMessage) {
        SelectionContainer {
            val label = when (message) {
                is PaymentMessage -> "送金元 ${message.sender}\n受取先 ${message.destination}\n取引ハッシュ"
                is ReliefClaim -> "受給ウォレット ${message.wallet}\n請求ID"
            }
            Text("$label\n${message.hash}", style = MaterialTheme.typography.bodySmall)
        }
        TextButton(onClick = {
            getSystemService(ClipboardManager::class.java)
                .setPrimaryClip(ClipData.newPlainText("XRPL transaction hash", message.hash))
        }) { Text(if (message is ReliefClaim) "請求IDをコピー" else "取引ハッシュをコピー") }
    }
}
