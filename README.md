# Adaptive Recovery Money

**[Demo (YouTube)](https://youtu.be/2SKWGbdyhbM)**

**[Open the web app](https://adaptive-recovery-money.vercel.app/)** · **[View the presentation](https://canva.link/ttq05ru9yfvzzut)** · **[Download the Android preview APK](https://github.com/Jun0908/Adaptive_Recovery_Money_Project/releases/download/v0.1.0-android-preview/Adaptive-Recovery-Money-Android-v0.1.apk)**

[日本語版](README.ja.md)

A family can receive relief money while its grocery store is still empty. Adaptive Recovery Money helps donors fund both sides of recovery. Households need purchasing power, shops need stock, and carriers need fuel to move it.

![Three barriers to getting essentials after a disaster: cut roads, offline payments and empty shelves.](docs/media/disaster-disruptions-en.jpg)

## Before roads close

In our Kesennuma tsunami scenario, modeled flooding cuts the warehouse route to Karakuwa. Three days of demand (90 L) minus local stock (40 L) leaves **50 L of water to stage in advance**.

![The routing model compares normal access with modeled flooding, searches for a detour and identifies the water shortage.](docs/media/logistics-risk-en.gif)

## From funding to supplies

The agent proposes local procurement, and the city approves the plan. In the delivery simulation, two foundations reserve **5 RLUSD**. The shop and carrier receive **4** up front, move the water to the hub, and distribute it to residents. The unused **1** returns to its donor.

![Funding reaches the shop and carrier before water moves to the hub and residents. The unused reserve returns to its donor.](docs/media/supply-funding-en.gif)

**BlueTruth (in development)** records handovers at the distribution desk during an outage and syncs the receipts when connectivity returns.

## When local shops can restock

Where goods are available, household grants let people choose what they need. Where shelves are empty, financing restocking and transport helps local shops serve those households again.

![Project concept: assess shortages, fund households and suppliers, restock shops, and resume local trade.](docs/media/local-supply-recovery-en.jpg)

**Verified on XRPL Testnet.** In a separate household grant run, Token Escrow locked each donor’s funds. Household A received **2 RLUSD from the city and 1 from the foundation**. The city recovered the remaining **2 RLUSD** after expiry. All three transactions are public.

[City payout](https://testnet.xrpl.org/transactions/B314200FE339544E8D7BC6B02348BA7FDC6540F8D1B125CBCD04B3BEC99636A6) · [Foundation payout](https://testnet.xrpl.org/transactions/CCCF9B8F116341DE4A72E5260805D1B5B3349E92831D050CCE809875A7970B8C) · [Verify the refund](https://testnet.xrpl.org/transactions/ED150FC43CB37E3013E350F34482ABDBBB70FDD8BD445267FC235EA2EA84A110)

<details>
<summary>Run locally</summary>

From the repository root with Python 3.11 in an active virtual environment, run the following commands.

```sh
python -m pip install -r requirements-dev.txt
python -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

Keep the server running, then open `http://127.0.0.1:8770/` in a browser on the same computer.

[Local development guide](docs/local-development.en.md) · [Use the hosted demo](https://adaptive-recovery-money.vercel.app/)

</details>

Road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
