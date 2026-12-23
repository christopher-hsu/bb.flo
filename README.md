# bb.flo

A calm, free, private cycle and fertility tracker designed to be installed on an iPhone via **Add to Home Screen**.

- **100% private & local:** No accounts, no servers, no ads, no analytics. All logged data stays on the device (IndexedDB).
- **Zero build step:** Pure HTML, CSS, ES modules, and a Service Worker — works completely offline.
- **Built for real life:** Separates spotting from real period days, supports irregular/post–birth control cycles with outlier exclusion, and includes a clean **Track Cycle ↔ Trying to Conceive** mode switch.

## Deploy to GitHub Pages

1. Create a public repo named **`bb.flo`** under **`christopher-hsu`** on GitHub.  
   *(Safe to be public: only the empty app code lives on GitHub — zero personal health data is ever stored there.)*
2. Push this folder to the `main` branch:
   ```bash
   git init -b main
   git add .
   git commit -m "Initial bb.flo app"
   git remote add origin https://github.com/christopher-hsu/bb.flo.git
   git push -u origin main
   ```
3. On GitHub, go to **Settings → Pages**:
   - Source: **Deploy from a branch**
   - Branch: **`main`** / **`/ (root)`** → **Save**
4. After ~30 seconds, your app will be live at:  
   **`https://christopher-hsu.github.io/bb.flo/`**

## Add to iPhone Home Screen

1. Open `https://christopher-hsu.github.io/bb.flo/` in **Safari** on the iPhone.
2. Tap the **Share** button (box with arrow).
3. Tap **Add to Home Screen** → **Add**.
4. Open **bb.flo** from the Home Screen icon — it launches fullscreen and works offline.

## Backing Up Data

Go to **Settings → Back Up to Files (JSON)** to open the native iPhone Share Sheet, then tap **Save to Files** (choose *On My iPhone* or *iCloud Drive*).

**Tip:** Create a **`bbflo backups`** folder once inside Files (no dot so iPhone doesn’t treat it as a file extension), then tap **`···` → Sort By → Date** so the newest dated backup always appears at the top when restoring. You can restore anytime from **Settings → Restore from File**.

## Disclaimer

Calendar-based cycle and fertile-window predictions are estimates only and are not guaranteed contraception or medical advice.
