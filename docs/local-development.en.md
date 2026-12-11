# Local development and testing

[日本語版](local-development.md) · [Project overview](../README.md)

## Run the app

Use Python 3.11. Run these commands from the repository root.

**Windows PowerShell**

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

**macOS and Linux**

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

Keep Uvicorn running and open `http://127.0.0.1:8770/` in a browser on the same computer. The interactive API reference is at `http://127.0.0.1:8770/docs`. [Open the hosted demo](https://adaptive-recovery-money.vercel.app/)

Use **EN / JP** at the top right to switch languages. The app retains the selected scenario, road closures, and results. The browser remembers your language preference. Roads without an English label use their OpenStreetMap names.

## Disaster relief demo

Open `http://127.0.0.1:8770/relief.html` to inspect the damage oracle, transaction drafts from the AI Starter Kit, and escrow by donor. In the operator controls, choose **Review evidence and transaction drafts**, approve the allocations, and choose **Download signed BlueTruth claim**. To practice without Bluetooth devices, load the same file under **Manually relay a signed claim**. Practice mode simulates the amounts and state changes.

To use Claude for the analysis, set `RELIEF_AI=claude` before starting the server. Sign in to the Claude CLI and make it available on your `PATH`. The dashboard displays the XRPL Docs MCP lookup and the model’s analysis separately.

### Test a BlueTruth handover with Mac and Android

1. Start the local server on the Mac. In desktop Chrome, open `http://127.0.0.1:8770/bluetruth/`. The desk can run in practice mode with the default setup. For Testnet recording, start the server with the Testnet settings below and enter the operator token in the registration form.
2. Install `android/app/build/outputs/apk/debug/app-debug.apk` on the Android phone and pair it with the Mac. Use the app’s public-key sharing action and paste the public key into Chrome’s initial desk ledger registration form. After the page is available offline and the ledger is registered, keep using the same Chrome profile and URL.
3. Turn off Wi-Fi on both devices and mobile data on Android. Reopen Chrome, scan the desk QR code on Android, and start listening. Select **Connect phone** in Chrome. Claim one box of water on Android, then select **Start handover** at the desk. Hand over the water and mark the handover complete.
4. Reopen Chrome and repeat the same claim. The desk should report that one box has already been handed over. When connectivity returns, the desk retries the receipt. In Testnet mode it displays the transaction link once the ledger validates it.

The demo uses Household A’s synthetic DID and one Karakuwa distribution desk. Practice desk rules are valid for seven days from registration. Clearing the Chrome site data disables intake. To start a separate demo, use a new `RELIEF_STATE` file and a separate Chrome profile.

For Testnet registration, select **Check or renew Household A credential** in the operator controls first. If renewal is pending, select the same button again to check its status. Connect the phone and register the desk ledger in Chrome, then confirm the signature on Android. The desk authorization lasts until the credential expires. Use the link on the desk page to verify the ledger index and the credential acceptance transaction.

### Configure XRPL Testnet

```powershell
.\.venv\Scripts\python.exe -m logistics.relief_setup
$env:RELIEF_CONFIG = 'data/local/relief-wallets.json'
$env:RELIEF_ADMIN_TOKEN = [guid]::NewGuid().ToString('N')
.\.venv\Scripts\python.exe -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

Fund the city and foundation addresses printed by the setup command with at least 200 and 50 test RLUSD, respectively. Keep the operator token local and enter it when approving allocations. Use separate state files for practice and Testnet. A new `RELIEF_STATE` path starts a separate demo. Use one Uvicorn worker for a shared state file. [Official RLUSD faucet](https://tryrlusd.com/)

In a previous Testnet run, we acquired test RLUSD with test XRP through a public Testnet AMM. Household A received 100 RLUSD from the city and 50 RLUSD from the foundation. The city recovered a separate allocation of 100 RLUSD after expiry. [City payout](https://testnet.xrpl.org/transactions/E7299FD29E9C648F993B7EAE0337D27C281452E8EEDCBB59E621B7740EFF9FA0) · [Foundation payout](https://testnet.xrpl.org/transactions/D48171DA3E31980BED6A81A1549882F3E7548A185F7202739117B1A63E032A27) · [City refund](https://testnet.xrpl.org/transactions/EB2CBBCEB80D032AFD091B5711EBC5FEB11F46D461F6863B9B44F8742D968F08)

Protocol tests can use ARM, a token from a separate issuer. Run `python -m logistics.relief_setup --fixture data/local/relief-fixture-wallets.json` and point `RELIEF_CONFIG` and `RELIEF_STATE` at paths dedicated to the fixture. The dashboard identifies ARM as a test fixture token.

### Purchase a road report through t54

Configure a `research` wallet for the purchase and a `road-report` wallet for the report provider. Both accounts need a trust line for official Testnet RLUSD. Fund the research wallet for up to 0.01 RLUSD plus XRP fees. Set `ROAD_REPORT_URL` to the signed report provider’s URL to enable **Ask the agent to obtain road evidence** in the operator controls.

For a local fixture, set `ROAD_REPORT_FIXTURE=1` and use the full URL for `/api/relief/road-report-fixture` on the same server. While settlement is pending, the app looks up the same signed transaction. If t54 declines settlement, the report remains flagged for review.

### Relay a claim with two Android phones

Install the APK from the companion `XRPL_Bluetooth` project on two phones and pair them over Bluetooth. Copy the signed claim JSON to phone A, then transfer it to phone B with internet connectivity disabled. When phone B shows **Claim received / pending**, connect only that phone to the computer over USB and authorize debugging. Run `adb -s <receiver-serial> reverse tcp:8770 tcp:8770` and use the app’s action to relay the claim to the relief service and check the result. The reverse tunnel simulates restored connectivity for the receiver.

### Relief assumptions and threat model

The current scenario uses observations from March 11, 2011. It assigns 40 points for instrumental seismic intensity of 5.5 or higher in Karakuwa and 30 points for a minimum observed tsunami height of 3 m or higher at the offshore Kesennuma–Hirota Bay GPS station. The inundation extent derived from GSI aerial and satellite imagery serves as a geographic reference. The 30 points for a district becoming unreachable come from the road simulation. The dashboard provides the original sources and observation times. The earlier 250 RLUSD run used simulated observations.

The service verifies the registered wallet’s signature and checks the claim against the allocation, destination, and expiry. Before submitting to the ledger, it saves the signed transaction and hash so it can recover and check the same allocation after a restart. A leaked escrow fulfillment could release funds ahead of approval. Keep local signing keys and fulfillments in private files dedicated to testing. A monitoring worker initiates cancellation after expiry and records the refund when the ledger validates it.

A production deployment would require agreement on credential issuers, authentication of donor privileges, signing controls across organizations, signing on recipients’ devices, an alternate intake process during outages, an appeals process, monitoring, and audit. The demo issues signed files using synthetic household keys. Donor tabs filter the audit display.

## Logistics simulation

The FastAPI service models how assumed road closures affect delivery routes, facility access, and supply shortages in Kesennuma. It serves the dashboard and the API together. At startup it loads an imported map when available, or uses the bundled sample map.

### Three-minute demo

Start with the bundled sample map to reproduce these figures. Set `LOGISTICS_MAP=sample` before starting Uvicorn if you have already imported a map.

1. Keep the normal scenario and select the port district under district impacts. Check that the trip takes 10 minutes.
2. Select the harbor access road on the map, or select it in the road controls and toggle the closure. The closed route appears as an orange dashed line. The district shows 15 minutes, a 5-minute increase.
3. Clear the manual closure to restore the 10-minute route.
4. Select the compound disaster scenario, set the planning period to three days, and select Karakuwa. The map highlights isolated districts. The proposal for Karakuwa Shelter is to stage 50 L of water, based on 90 L of demand minus 40 L in stock.
5. Open the details to see the item inventory, staging proposal, agent explanation, and calculation assumptions. Open the data sources to check which inputs are simulated.

### Import real geography

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-geo.txt
.\.venv\Scripts\python.exe -m logistics.import_geo
$env:LOGISTICS_MAP = 'data/local/kesennuma.geojson'
.\.venv\Scripts\python.exe -m uvicorn logistics.main:app --host 127.0.0.1 --port 8770
```

The importer reads roads, shops, buildings, and facility references from OpenStreetMap. To use a downloaded OSM XML file, pass `--osm-file path/to/map.osm` to the import command. OSMnx builds the directed road graph, and NetworkX calculates delivery routes. At district reference points, the importer records J-SHIS 250 m mesh metadata, GSI elevation, and source and coordinate information. Coverage is limited to the Kesennuma demo area. If the road import fails, the app uses a valid saved snapshot or the bundled sample. If the import cannot retrieve J-SHIS or elevation data, it skips those layers and prints a warning. [OpenStreetMap attribution](https://www.openstreetmap.org/copyright) · [J-SHIS hazard API](https://www.j-shis.bosai.go.jp/api-pshm-meshinfo) · [GSI elevation tiles](https://maps.gsi.go.jp/development/ichiran.html)

The app automatically looks for `data/local/kesennuma.geojson`. Set `LOGISTICS_MAP=sample` to select the bundled map explicitly.

### Model assumptions

- The scenarios represent shaking and tsunami effects as assumed closures. J-SHIS 30-year exceedance probabilities and GSI elevation are reference layers. The road model uses the supplied closures as inputs.
- Real-geography mode converts road distance to time at a uniform 30 km/h. The sample map defines travel times in GeoJSON. The graph excludes traffic conditions, individual turn restrictions, and routes outside the study boundary.
- Facility locations used for delivery, population, stocks, and demand are modeled inputs. The model assumes zero resupply for unreachable districts and sufficient resupply for reachable ones. Shortage is `max(0, daily demand × days − stock)`. Shortage days express the same result in units of daily demand.
- The staging rule picks the fastest candidate facility within the district that is reachable under normal conditions. Reviewers need to confirm facility safety and capacity in the field. The proposal goes to a human reviewer before any separate approval or payment.

### API and logistics agent

| Endpoint | Use |
| --- | --- |
| `GET /api/prediction/map-data` | Fetch GeoJSON, feature IDs, scenarios, and data sources. |
| `POST /api/prediction/simulate` | Compare baseline and disrupted access, closures, and district shortages. Example request body is `{"scenario":"compound","closed_road_ids":[],"days":3}`. |
| `GET /api/prediction/recommendations?simulation_id=<id>` | Fetch the staging proposal and explanation for one run. The server keeps the latest 128 runs in one process until restart. |

The logistics API runs independently of the handover desk. Start the local app with one Uvicorn worker.

The agent displays a template explanation by default. To enable an OpenAI model, set `LOGISTICS_AI_MODEL` to a model that supports JSON output and set `OPENAI_API_KEY`. The service sends the computed observations to the model to organize the explanation. Python supplies the numbers, district names, and staging locations used in the Japanese text. The agent falls back to the template if the API fails or returns an invalid response.

## Run tests

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

On macOS and Linux, use `.venv/bin/python -m pytest -q`. The tests cover the five scenarios, the 10-to-15-minute detour, the 50 L staging proposal, isolation between simulation runs, invalid inputs, missing data, and AI fallback. They run without external connections or API keys.

Previous development checks covered the dashboard’s manual closure controls, the 50 L proposal, the real geography import, and all five scenarios. AI tests used simulated responses.
