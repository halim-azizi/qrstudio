# QRStudio — Permanent QR Code Generator & Scanner

A completely free, privacy-first, zero-backend web application to generate permanent, non-expiring QR codes and scan QR codes locally inside your browser.

## Features
- **9 Direct Static Payload Types**: Website URL, Wi-Fi Network (WPA/WEP/Open + Hidden), vCard 3.0 Contact, Plain Text, Email, WhatsApp, SMS, Phone Call, and Geo Location.
- **Zero Expiring Links**: Encodes data directly into the ISO/IEC 18004 QR matrix — no redirect URLs, no accounts, no tracking.
- **Design & Branding Studio**: Square/Rounded/Dots/Diamond modules, Square/Rounded/Circle corner eyes, solid or 2-stop gradient colors, transparent background option, center logo overlay with automatic High (30%) error correction, bottom caption frame, and real-time scannability contrast checker.
- **Print-Ready Exports**: Vector SVG, high-resolution PNG (512px / 1024px / 2048px), Clipboard PNG copy, and local Saved Library (`localStorage`).
- **Built-in Local Scanner**: Decode QR codes from dropped/uploaded/pasted (`Ctrl+V`) images or live webcam using `jsQR` completely client-side.

## Development & Build
```bash
npm install
npm run dev            # Local dev server (http://localhost:4201)
npm test               # Run Vitest unit suite
npm run build          # Production build -> dist/
npm run build:gh-pages # Production build for https://halim-azizi.github.io/qrstudio/
```

## License
MIT ([LICENSE](LICENSE))
