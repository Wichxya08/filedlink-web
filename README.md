# FiledLink

Plan a LoRa sensor installation, inspect terrain in 3D, compare receiver sites and check readings from the same field dashboard. The interface supports Thai and English.

## เปิดบนคอม Windows

1. ติดตั้ง **Node.js 22.12 ขึ้นไป** ถ้าเครื่องยังไม่มี
2. บน GitHub กด **Code → Download ZIP** แล้วแตกไฟล์
3. ดับเบิลคลิก **Start-FiledLink.cmd** เบราว์เซอร์จะเปิด [FiledLink บนเครื่องนี้](http://localhost:5180/) เปิดหน้าต่างที่รันเว็บค้างไว้ระหว่างใช้งาน ปิดด้วย Ctrl+C

## Run locally

With Node.js 22.12 or later, open a terminal in the extracted folder and run:

```sh
npm start
```

Open [http://localhost:5180/](http://localhost:5180/). All application modules, the map renderer, the hillside elevation clip, the trained classifier and the recorded soil test ship with the repository. No package installation or build is required. To change the port, set `PORT` in a local `.env` and restart.

### Try it

- [Place sensors on the hillside](http://localhost:5180/?example=hill&view=3d#planner). Three sensors share one receiver. Move the receiver, then open **Check signal** to compare distances and estimated paths.
- [Read the recorded sensor test](http://localhost:5180/#data). The archive contains eight soil readings from device 1 on **30 October 2026**, shown in Bangkok time. The hillside practice stream is separately labeled.
- For live readings, choose **Live farm**, sign in with an authorized farm account and refresh. FiledLink checks farm membership and reads the existing Supabase RPC. This release does not provision a database or upload readings.
- For the optional Gemini advisor, copy `.env.example` to `.env`, set your own `GEMINI_API_KEY`, restart the server and open **Check signal**. The server keeps the key on your computer. Plan scores and built-in guidance are available without a key.

## Browser and network

The local server listens on the loopback interface. Local saved plans and language choices belong to the browser and address where you open the site. The public static edition runs the same planner, recorded test and a labeled browser-based practice stream. The optional Gemini service runs on the local server.

Basemap tiles, live terrain outside the bundled scene, flood layers, live farm readings and Gemini use external services and require internet access. A WebGL-capable browser is required for 3D. Link scores are planning estimates. Confirm packet delivery at the site before installation.

## Code and checks

- `dist/` contains the web app, maps, licensed local libraries and the recorded test.
- `worker/` contains the local JSON API handlers. `scripts/` contains the loopback server and launcher.
- `ml/` documents the satellite classifier, training inputs and terrain clips.
- Run `npm test` to check the radio model, terrain, map interactions at the model level, sensor data, API and local release. GitHub Actions runs the tests on supported Node versions. For a public preview, select **GitHub Actions** under the repository's **Settings → Pages**, then run **Verify and publish FiledLink** from Actions. It publishes only `dist/` after the checks pass.

[Data handling](dist/privacy.html) · [Project use](dist/terms.html)
