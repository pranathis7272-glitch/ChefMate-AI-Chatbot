# ChefMate – AI Cooking Assistant (Google AI Studio Export)

This folder contains the source exported from your Google AI Studio ChefMate app. The React/TypeScript frontend and Express/Gemini server are kept together so the original app interface and features can run locally.

## Requirements
- Node.js 20.19+ (or 22.12+)
- npm
- A Gemini API key from Google AI Studio for live AI features

## Run in VS Code on Windows

1. Extract this folder.
2. In VS Code choose **File → Open Folder** and select the folder that contains `package.json` (not a parent folder).
3. Open **Terminal → New Terminal**.
4. Check Node and npm:
   ```powershell
   node -v
   npm -v
   ```
5. Install packages:
   ```powershell
   npm install
   ```
6. Create your environment file by copying `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
7. Open `.env` and replace `MY_GEMINI_API_KEY` with your own Gemini API key. Keep this key private; never upload `.env` to GitHub.
8. Start the app:
   ```powershell
   npm run dev
   ```
9. Open the local URL printed in the terminal (normally `http://localhost:3000`).

Keep the terminal running while you use the app. Press `Ctrl + C` to stop it.

## Production build
```powershell
npm run build
npm start
```

## Project layout
- `src/App.tsx` – original ChefMate React app interface and interactions
- `src/index.css` – original global styles
- `src/data/recipes.ts` – cuisine choices, recipe data helpers and food image URLs
- `src/types.ts` – TypeScript data types
- `server.ts` – Express API server and Vite development server; handles Gemini requests
- `chefmate/backend/` – additional Python Flask backend included in the original export
- `chefmate/frontend/` – additional frontend assets included in the original export

## Important notes
- The primary app to run is the React + Express project at the root. Use `npm run dev`, not `python app.py`.
- The Python backend in `chefmate/backend/` is an additional export component and is not needed to launch the root React app.
- The app's AI-powered chat and recipe generation require a valid Gemini API key in `.env`.
- Food photographs are loaded from the image URLs in `src/data/recipes.ts`, so an internet connection is needed for those images.
- If you see a port-in-use error, stop the other app using that port or change `PORT` in `.env`.
