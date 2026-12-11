# Adaptive Recovery Money

**[デモ動画（YouTube）](https://youtu.be/2SKWGbdyhbM)**

**[Webアプリを開く](https://adaptive-recovery-money.vercel.app/)** · **[発表スライドを見る](https://canva.link/ttq05ru9yfvzzut)** · **[Androidプレビュー版APKをダウンロード](https://github.com/Jun0908/Adaptive_Recovery_Money_Project/releases/download/v0.1.0-android-preview/Adaptive-Recovery-Money-Android-v0.1.apk)**

[Read in English](README.md)

支援金が届いた日にも、近所の店の棚は空かもしれません。住民には生活費を、店には仕入れ資金を、配送業者には運ぶための資金を。Adaptive Recovery Money は、地域で何が止まっているかに応じて支援を組み合わせ、住民が再び必需品を手にできる状態を目指します。

![道路が寸断される、決済が止まる、店の在庫が尽きるという災害時の三つの課題](docs/media/disaster-disruptions.jpg)

## 道路が途切れる前に備える

気仙沼の津波シナリオでは、浸水想定を適用すると倉庫から唐桑方面への迂回路がなくなります。3日分の想定需要90 Lから在庫40 Lを引いた **水50 L** が、事前に運ぶ量です。

![物流モデルが平常時と津波想定時の経路を比較し、唐桑方面の孤立と水の不足量を示す](docs/media/logistics-risk-ja.gif)

## 支援金が物資に変わるまで

Agentが地域の店での調達を提案し、市が承認します。配送シミュレーションでは、海外の2財団が **5 RLUSD** を確保。店と配送業者に **4 RLUSD** を先払いして、水を拠点から住民へ届けます。使わなかった **1 RLUSD** は財団に戻ります。

![支援基金から店舗と配送業者へ先払いし、水が拠点を経て住民に届き、未使用分が財団へ戻る](docs/media/supply-funding-ja.gif)

**BlueTruth（開発中）** は、通信が途切れた拠点で物資の引き渡しを記録し、回線復旧後に受領記録を同期する仕組みです。

## 地域の店に商品が戻るまで

商品がある地域では、給付を受けた住民が必要なものを選べます。棚が空の地域では、仕入れと配送にも資金を届けることで、地元の店が再び住民に商品を供給できます。

![被害と在庫を確認し、住民と店舗・物流の双方を支え、地元で買い物ができる状態を取り戻す構想](docs/media/local-supply-recovery.jpg)

**XRPL Testnetでの検証**　世帯への直接給付では、Token Escrowでドナーごとに資金を確保しました。世帯Aへの給付は **市から2、財団から1 RLUSD**。未請求の **2 RLUSDは市に返還**され、各組織が同じ台帳で照合できます。

[市からの給付](https://testnet.xrpl.org/transactions/B314200FE339544E8D7BC6B02348BA7FDC6540F8D1B125CBCD04B3BEC99636A6) · [財団からの給付](https://testnet.xrpl.org/transactions/CCCF9B8F116341DE4A72E5260805D1B5B3349E92831D050CCE809875A7970B8C) · [市への返還](https://testnet.xrpl.org/transactions/ED150FC43CB37E3013E350F34482ABDBBB70FDD8BD445267FC235EA2EA84A110)

<details>
<summary>ローカルで動かす</summary>

Python 3.11の仮想環境を有効にし、リポジトリのルートで実行します。

```sh
python -m pip install -r requirements-dev.txt
python -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

サーバーを起動したまま、同じPCのブラウザーで `http://127.0.0.1:8770/` を開きます。

[ローカル開発ガイド](docs/local-development.md) · [公開デモを開く](https://adaptive-recovery-money.vercel.app/)

</details>

道路データ © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。
