# 開発・検証手順

[English guide](local-development.en.md)

## 災害給付デモ

地図の「災害給付」から、被害オラクル、AI Starter Kitの取引案、ドナー別のEscrowを開けます。PC上の練習には次を実行します。

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
$env:RELIEF_AI = 'claude'
.\.venv\Scripts\python.exe -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

サーバーを起動したPCで、ブラウザーから給付ダッシュボードの `http://127.0.0.1:8770/relief.html` を開きます。「根拠と取引案を確認」から配分案を開いて承認し、「BlueTruth用の署名済み請求を保存」を選びます。Bluetooth実機を使わない練習では、同じファイルを画面下の「署名済み請求の手動中継」に読み込めます。練習モードの金額と状態遷移は模擬値です。`RELIEF_AI=claude` を使う場合、ログイン済みのClaude CLIをPATH上に置きます。XRPL Docs MCPへの照会とモデルの分析結果は個別に画面へ表示します。

### BlueTruthの物資受付をMacとAndroidで試す

1. MacでFastAPIを起動し、デスクトップ版Chromeでオフライン受付の `http://127.0.0.1:8770/bluetruth/` を開きます。Macの仮想環境では `.venv/bin/python -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770` を使います。受付単体の練習は給付設定なしで起動できます。Testnetへ記録する場合は下のTestnet設定で起動し、登録フォームに管理者トークンを入れます。
2. Androidに `android/app/build/outputs/apk/debug/app-debug.apk` を入れ、Macとペアリングします。Androidの「公開鍵を共有」で公開鍵をMacへ渡し、Chromeの「初回の台帳登録」に貼り付けます。ページの保存と台帳登録が完了したら、同じChromeプロファイルとURLを使い続けます。
3. MacのWi-FiとAndroidのWi-Fi・モバイルデータを切ります。Chromeを開き直し、AndroidでQRを読み取って「受信待機」を押し、Chromeから「スマホに接続」を選びます。Androidで「水1箱を受け取る」、Chromeで「引き渡しを開始」を押し、物資を渡して「引き渡し完了」を押します。
4. Chromeを開き直して再請求すると「引き渡し済み · 累計1箱」と表示します。ネットを戻すと受領記録を再送します。Testnetモードでは確定後に取引リンクが表示されます。

実演は仮DIDの世帯Aと唐桑の1拠点が対象です。受付ルールの有効期間は登録から7日です。登録後にChromeのサイトデータを消した場合は受付が停止します。新しい実演を最初から始める場合は、実演専用の別の `RELIEF_STATE` とChromeプロファイルを使います。

Testnetで窓口を登録する前に、管理者画面の［世帯AのCredentialを確認・更新］で資格を確認します。更新取引が確定待ちなら、同じボタンで続きを確認できます。MacとAndroidを接続し、Chromeで台帳を登録すると、Androidに署名の確認が出ます。受付許可はCredentialの期限まで有効で、受付画面のリンクから照合時の台帳番号と資格の受諾取引を確認できます。

### Testnetの設定

```powershell
.\.venv\Scripts\python.exe -m logistics.relief_setup
$env:RELIEF_CONFIG = 'data/local/relief-wallets.json'
$env:RELIEF_ADMIN_TOKEN = [guid]::NewGuid().ToString('N')
.\.venv\Scripts\python.exe -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

設定コマンドが表示する市・財団のアドレスに、それぞれ200・50以上のテスト用RLUSDを入れます。管理者トークンはローカルでのみ参照し、画面の承認操作で入力します。練習とTestnetは別の状態ファイルを使います。`RELIEF_STATE` で新しいファイルを指定した場合は別のデモとして扱います。保存先を共有するサーバーは1ワーカーで実行します。 [公式RLUSD Faucet](https://tryrlusd.com/)

実行済みのTestnetデモでは、テストXRPから公開TestnetのAMMを通じて公式テストRLUSDを調達しました。市の100と財団の50を世帯Aへ給付し、市の別枠100を期限後に返還しました。 [市の給付](https://testnet.xrpl.org/transactions/E7299FD29E9C648F993B7EAE0337D27C281452E8EEDCBB59E621B7740EFF9FA0) · [財団の給付](https://testnet.xrpl.org/transactions/D48171DA3E31980BED6A81A1549882F3E7548A185F7202739117B1A63E032A27) · [市への返還](https://testnet.xrpl.org/transactions/EB2CBBCEB80D032AFD091B5711EBC5FEB11F46D461F6863B9B44F8742D968F08)

プロトコルの試験用に `python -m logistics.relief_setup --fixture data/local/relief-fixture-wallets.json` で別発行者のトークンARMを用意できます。`RELIEF_CONFIG` と `RELIEF_STATE` を試験専用のパスに設定します。ダッシュボードはARMを「Test fixture token」と表示します。

### t54経由の道路報告の購入

Testnet用のウォレット設定に、調査費専用の `research` と報告提供側の `road-report` を用意します。両方に公式Testnet RLUSDのTrust Lineを張り、調査費専用口座には最大0.01 RLUSDの購入額とXRP手数料の残高を用意します。`ROAD_REPORT_URL` に署名付き報告の提供先を設定すると、管理者画面に［Agentで道路報告を取得］が出ます。開発用の模擬報告を使う場合は `ROAD_REPORT_FIXTURE=1` を設定し、同じサーバーの `/api/relief/road-report-fixture` の完全なURLを指定します。未確定の間は同じ署名済み取引を照会します。t54が決済を拒否した場合の画面は「要確認」のままです。

### BlueTruthで請求を中継する

隣接する `XRPL_Bluetooth` のAPKを2台に導入し、先にBluetoothでペアリングします。送信端末Aに署名済み請求JSONを入れ、通信を切った状態で受信端末Bに送ります。Bの「請求受付・未確定」を確認してから、BだけをUSBでPCにつなぎ、USBデバッグを許可して `adb -s <Bのシリアル> reverse tcp:8770 tcp:8770` を実行します。Bで「給付サービスに中継・結果確認」を押します。USBの逆トンネルはデモ用の復旧回線です。

### 前提と脅威モデル

新規デモは2011年3月11日の実観測を使います。唐桑町の計測震度5.5以上に40点、気仙沼広田湾沖のGPS津波観測の下限3 m以上に30点を適用します。国土地理院の空中写真・衛星画像から判読した浸水範囲は地理的な参考資料です。道路網で到達不能になった場合に加わる30点はシミュレーションの結果です。元資料と観測時刻は給付画面から確認できます。先に確定した250 RLUSDのデモには模擬観測を使いました。

請求は登録済みウォレットの署名を検査し、給付枠・宛先・期限を照合します。台帳提出前に同一取引を再照会するための署名済み取引とハッシュを保存し、再起動時に同じ枠を追跡します。解除証明の漏えいは承認前の解除につながるため、署名鍵と解除証明を保存するローカルファイルはテスト専用とし、公開しません。期限後の返還は監視ワーカーが起動し、取消の検証済み結果で返還済みにします。

実運用では資格発行主体の合意、ドナー権限の認証、複数組織での署名管理、受給者端末での署名、障害時の代替受付、異議申立て、監視と監査が必要です。デモでは合成世帯の鍵で署名済みファイルを発行し、ドナーのタブ切り替えは監査画面の表示フィルターです。

## 配送シミュレーション

想定した道路閉鎖が気仙沼の配送経路、施設の孤立、物資不足に与える影響を比べるMVPです。Python FastAPIで計算し、同じサービスからダッシュボードを配信します。取り込み済みの気仙沼地図があれば起動時に読み込みます。初回に地図を未取得の場合は、同梱の模擬地図が開きます。 [デモの概要](../README.ja.md)

## 起動

検証環境は Python 3.11、Windows PowerShell です。プロジェクトのフォルダーで実行します。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

サーバーを起動したPCのブラウザーで、ダッシュボードの `http://127.0.0.1:8770/` やAPI仕様の `http://127.0.0.1:8770/docs` を開けます。macOS／Linuxでは `.venv/bin/python` を使います。

画面右上の **EN / JP** で表示言語を切り替えられます。選択中のシナリオ、道路閉鎖、計算結果を保ったまま表示が変わります。ブラウザーを開き直すと前回選んだ言語が使われます。英語名が登録されていない実道路はOpenStreetMapの名称で表示されます。

## 3分デモ

1. 「平常時」のまま「地区別の影響」で「港湾地区」を選び、地区カードで10分と表示されることを確認します。
2. 地図上の港湾連絡道路をクリックします。地図の下の道路欄で「港湾連絡道路」を選び、「閉鎖 / 解除」を押しても切り替えられます。閉鎖した道路はオレンジの破線になり、地区一覧の港湾地区に所要時間15分と増加分5分が表示されます。
3. 「手動閉鎖を解除」で10分に戻します。
4. 「複合災害」を選び、想定期間3日で「地区別の影響」の「唐桑方面」を選びます。地図では孤立地区が赤く色分けされ、地区カードで水50 Lを唐桑方面避難所へ事前配置する案を確認できます。算定は3日分の需要90 Lから在庫40 Lを引いた値です。
5. 「詳細を見る」を開くと、全品目の在庫表、配置案、AI Logistics Agentの説明、計算の前提を確認できます。「データの出典」から、各地物や数値が模擬か実データかを確認できます。

## 実地理データに切り替える

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-geo.txt
.\.venv\Scripts\python.exe -m logistics.import_geo
$env:LOGISTICS_MAP = 'data/local/kesennuma.geojson'
.\.venv\Scripts\python.exe -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

道路、参考の店舗・建物・施設はOpenStreetMapから取得します。取得済みの対象範囲のOSM XMLは `logistics.import_geo --osm-file path/to/map.osm` で利用できます。道路をOSMnxで有向グラフに変換し、配送経路はNetworkXで計算します。地区の代表点でJ-SHISの250 mメッシュと国土地理院の標高を取得し、出典・取得日時・元座標系を記録します。取得範囲は気仙沼市内のデモ区域です。道路が取得できなければ既存のスナップショットを保ち、参照先に有効なスナップショットがなければ同梱データで起動します。J-SHISや標高だけが取得できなかった場合はそのレイヤーを省略し、取込コマンドに警告を表示します。 [OpenStreetMapとライセンス](https://www.openstreetmap.org/copyright) · [J-SHIS地震ハザードAPI](https://www.j-shis.bosai.go.jp/api-pshm-meshinfo) · [国土地理院の標高タイル](https://maps.gsi.go.jp/development/ichiran.html)

取り込み先が既定の `data/local/kesennuma.geojson` なら `LOGISTICS_MAP` の指定は省略できます。模擬地図を開く場合は、PowerShellで `$env:LOGISTICS_MAP = 'sample'` を指定して起動します。

## 計算と運用上の前提

- 強い揺れと津波は仮定した通行止めで表現します。J-SHISの30年超過確率と国土地理院の標高は参考表示です。道路故障確率や地震の日時は推定しません。
- 実地理モードでは車両向け道路の距離を一律30 km/hで時間に換算します。模擬モードでは所要時間をGeoJSONで定義しています。渋滞や右左折の個別制限、境界外の経路はモデル化していません。
- 倉庫・避難所・店舗の配送地点や人口・在庫・需要は模擬値です。配送不能地区の補給量はゼロ、到達可能地区への補給は十分と仮定します。地区ごとの不足量は `max(0, 日次需要 × 想定日数 − 在庫)` です。不足日数は不足量の日次需要換算です。
- 配置案は、平常時に搬入できる地区内候補のうち所要時間が最短の拠点へ、不足分を置くルールです。候補に設定された模擬施設の安全性や保管容量は実地確認が必要です。配置案は担当者が確認し、資金の承認や送金は起動しません。

## APIとAI Logistics Agent

| API | 使い方 |
| --- | --- |
| `GET /api/prediction/map-data` | GeoJSON、地物ID、シナリオ、出典を取得。 |
| `POST /api/prediction/simulate` | 例 `{"scenario":"compound","closed_road_ids":[],"days":3}` 。平常時と適用後の比較、閉鎖区間、地区別の不足と `simulation_id` が返る。 |
| `GET /api/prediction/recommendations?simulation_id=<id>` | 同じ実行の配置案と説明を取得。実行IDはサーバー再起動まで、直近128件を単一プロセス内に保持。 |

物流予測APIは受付機能から独立して動作します。ローカルMVPはUvicornの1ワーカーで起動します。

初期状態のAgentは定型の説明を表示します。環境変数 `LOGISTICS_AI_MODEL` にJSON出力に対応する利用可能なOpenAIモデル、`OPENAI_API_KEY` にキーを設定すると、計算済みの観測文を外部APIに渡し、読みやすい順に構成します。日本語の説明文に埋め込む数値・地区名・配置先はPython側の計算結果を使用します。APIの失敗や不正な応答では定型表示に戻ります。

## テスト

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

5シナリオ、10→15分の迂回、50 Lの配置、異なる実行結果の分離、異常入力、欠測、AIの定型表示への切り替えをテストします。専用のAPIキーや外部接続はテスト実行に不要です。

検証時は新規仮想環境でテストが通過しました。ブラウザーで道路の閉鎖・解除と水50 Lの提案を確認し、実地理データの取込と5シナリオの計算を確認しました。外部AIは応答を模擬して検証しました。
