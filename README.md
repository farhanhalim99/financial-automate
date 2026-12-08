# Financial Automate (Working Title)

A minimalist, Apple-inspired personal finance and automatic spend tracker built for Malaysian payment workflows (**Apple Pay**, **Samsung Pay**, **DuitNow QR**) and monthly salary deductions (**EPF**, **SOCSO**, **EIS**, **PCB**).

## Features Included
- **Overview Dashboard**: Monthly remaining budget balance, safe daily spend allowance, net take-home salary summary, spending-by-category donut & budget caps, daily spending rhythm chart, and payment rail split.
- **Auto-Capture Engine**:
  - Smart notification/SMS/receipt parser for Maybank, CIMB, MAE, TNG eWallet, Apple Wallet, and Samsung Pay alerts.
  - 1-click tap & QR simulation (`Apple Pay`, `Samsung Pay`, `DuitNow QR`) for instant testing.
  - URL deep-link capture (`?capture=1&method=apple_pay&amount=14.90&merchant=Zus+Coffee`) for iOS Shortcuts.
  - Optional local webhook (`POST http://localhost:8787/api/capture`) via `start-server.ps1`.
- **Monthly Salary & Mandatory Deductions**:
  - Configure Gross Monthly Salary, EPF (KWSP), SOCSO (PERKESO), EIS (SIP), PCB/MTD tax, and custom fixed commitments (rent, PTPTN, takaful).
  - Live waterfall calculation from Gross → Net Take-Home → Spendable Pool → Planned Monthly Savings.
- **Budget Allocation**:
  - Switch between auto-summing category caps or setting a custom overall monthly budget, with per-category utilization bars.
- **Privacy Mode & Exports**:
  - Eye toggle in the top bar blurs all RM figures; export transactions to CSV or full JSON backup.

## How to Run
1. **Instant Open (No Setup)**: Double-click `index.html` to open directly in Microsoft Edge or Chrome.
2. **With Local Webhook Server** (recommended if sending iOS Shortcut / Samsung Routines HTTP requests on localhost):
   ```powershell
   .\start-server.ps1
   ```
   Then open `http://localhost:8787`.
