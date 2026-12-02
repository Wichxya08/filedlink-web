# FiledLink

Plan a LoRa sensor installation, inspect terrain in 3D, compare receiver sites and check readings from the same field dashboard. The interface supports Thai and English.

เปิด [แปลงเดโม](http://localhost:5180/) เพื่อดูขอบสวน 10 ไร่ ตัวรับหนึ่งตัว และเซ็นเซอร์สามจุดในมุม 3D กด **เน้นเรือนยอด** เพื่อดูพุ่มต้นไม้ เลือกหมุดแล้วกด **เช็กสัญญาณ** เพื่อดูผลของจุดนั้น ปุ่ม **เริ่มเดโมใหม่** คืนแปลงตัวอย่าง ส่วน **กลับไปแผนของฉัน** เปิดงานที่บันทึกไว้ในเครื่อง

The default farm uses bundled elevations, contour lines and representative tree crowns for Huai Khayeng. The planner and Check signal share the active layout. Demo edits survive a refresh in the same visit. To open a saved personal field directly, use [My plan](http://localhost:5180/?plan=mine#planner).

## เปิดบนคอม Windows

1. ติดตั้ง **Node.js 22.12 ขึ้นไป** ถ้าเครื่องยังไม่มี
2. บน GitHub กด **Code → Download ZIP** แล้วแตกไฟล์
3. ดับเบิลคลิก **Start-FiledLink.cmd** เบราว์เซอร์จะเปิด [FiledLink บนเครื่องนี้](http://localhost:5180/) เปิดหน้าต่างที่รันเว็บค้างไว้ระหว่างใช้งาน ปิดด้วย Ctrl+C
4. [เปิดแปลงตัวอย่างเพื่อถาม Gemini](http://localhost:5180/?example=hill&view=3d&ask=1#advisor) แล้วพิมพ์คำถาม เช่น “ถ้าย้ายตัวรับ จุดนี้จะได้กี่คะแนนและห่างเท่าไร?” สำหรับแปลงของคุณ ให้เลือกเซ็นเซอร์ใน **เช็กสัญญาณ** แล้วกด **ถาม Gemini เกี่ยวกับจุดนี้** บนเครื่องใหม่ กด **เชื่อม Gemini บนเครื่องนี้** แล้ววางคีย์จาก Google AI Studio เพียงครั้งเดียว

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
- In **Check signal**, select a sensor and ask Gemini a question about its score, the distance after a receiver move, or a field test. Switching between **Before move** and **After move** keeps that sensor selected. Soil-reading questions can reference the dated archive from **Sensor readings**.
- To connect a different computer, open [Gemini settings](http://localhost:5180/settings/gemini?lang=en), paste a Google AI Studio key, and select **Test and connect**. A successful reply saves the key for this operating-system user. On Windows the local server encrypts it with Windows user protection. The project ZIP contains no key. Alternatively, set `GEMINI_API_KEY` in the local server environment and restart. A key saved in settings takes precedence.

## Browser and network

The local server listens on the loopback interface. Local saved plans and language choices belong to the browser and address where you open the site. The public static edition runs the same planner, recorded test and a labeled browser-based practice stream. The optional Gemini service runs on the local server.

Basemap tiles, live terrain outside the bundled scene, flood layers, live farm readings and Gemini use external services and require internet access. A WebGL-capable browser is required for 3D. Link scores are planning estimates. Confirm packet delivery at the site before installation.

## Code and checks

- `dist/` contains the web app, maps, licensed local libraries and the recorded test.
- `worker/` contains the local JSON API handlers. `scripts/` contains the loopback server and launcher.
- `ml/` documents the satellite classifier, training inputs and terrain clips.
- Run `npm test` to check the radio model, terrain, map interactions at the model level, sensor data, API and local release. GitHub Actions runs the tests on supported Node versions. For a public preview, select **GitHub Actions** under the repository's **Settings → Pages**, then run **Verify and publish FiledLink** from Actions. It publishes only `dist/` after the checks pass.

[Data handling](dist/privacy.html) · [Project use](dist/terms.html)
