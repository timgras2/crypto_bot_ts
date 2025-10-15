# GEMINI.md - Project Overview

This document provides a comprehensive overview of the `crypto-bot-ts` project, intended to be used as a context for AI-driven development.

## 1. Project Overview

This is a fully automated cryptocurrency trading bot for the MEXC exchange, built with TypeScript. Its primary function is to detect new token listings on MEXC and execute trades with a configurable trailing stop-loss to protect profits and limit losses.

### Key Features:

*   **New Listing Detection:** Automatically monitors the MEXC exchange for newly added trading pairs.
*   **Automated Trading:** Places market buy orders for new listings that meet certain criteria (e.g., volume).
*   **Trailing Stop-Loss:** Implements a dynamic stop-loss that adjusts as the price of an asset increases, locking in profits.
*   **Scheduled Listings:** Allows pre-scheduling trades for announced listings with high precision.
*   **State Recovery:** Can resume monitoring active trades after a restart.
*   **Web Dashboard:** A React-based user interface for real-time monitoring of active trades, completed trades, and overall performance statistics.
*   **API Server:** An Express.js server that provides data from the bot to the web dashboard.

### Technology Stack:

*   **Backend & Bot:** Node.js, TypeScript
*   **Frontend (UI):** React, TypeScript, Vite
*   **API:** Express.js
*   **Configuration & Validation:** `dotenv`, `zod`
*   **Testing:** Jest, `ts-jest`
*   **Linting & Formatting:** ESLint, Prettier
*   **Logging:** Winston
*   **Concurrency:** `concurrently` for running multiple services in development.

### Architecture:

The project is a monorepo-like structure with two main parts:

1.  **The Bot (`src/`):** The core application that runs in a Node.js environment.
    *   `src/main.ts`: The main entry point and orchestrator for the bot.
    *   `src/api/mexc.ts`: A client for interacting with the MEXC exchange API.
    *   `src/market/tracker.ts`: Logic for tracking markets and detecting new listings.
    *   `src/trade/manager.ts`: Manages the lifecycle of trades, including buying, selling, and monitoring with the trailing stop-loss.
    *   `src/scheduler/listing-scheduler.ts`: Handles the logic for pre-scheduled trades.
    *   `src/server/api.ts`: The Express API that serves data to the UI.
    *   `data/`: Directory where runtime data (active trades, market history) is persisted as JSON files.

2.  **The UI (`ui/`):** A React single-page application.
    *   `ui/src/components/Dashboard.tsx`: The main dashboard component that aggregates and displays all the information.
    *   `ui/src/hooks/`: Custom React hooks for fetching data from the bot's API.
    *   The UI is built with Vite and communicates with the API server running on port 3001.

## 2. Building and Running

Configuration is managed through a `.env` file in the root directory. A `.env.example` file is provided as a template.

### Key Commands:

*   **Install Dependencies:**
    ```bash
    npm install
    ```

*   **Build the Project:** (Compiles TypeScript to JavaScript in `dist/`)
    ```bash
    npm run build
    ```

*   **Run the Bot (Development):** (Uses `tsx` for hot-reloading)
    ```bash
    npm run dev
    ```

*   **Run the Full Stack (Development):** (Runs the bot, API server, and UI concurrently)
    ```bash
    npm run dev:all
    ```

*   **Run in Production:** (Runs the compiled code from `dist/`)
    ```bash
    npm start
    ```

*   **Run Tests:**
    ```bash
    npm test
    ```

*   **Lint and Format:**
    ```bash
    npm run lint
    npm run format
    ```

## 3. Development Conventions

### Git and Commits:

The project follows a strict Git strategy documented in `docs/GIT_STRATEGY.md`.
*   **Branching:** Uses a feature-branching model (e.g., `feature/`, `fix/`, `refactor/`). All work is done on branches and merged into `main` via Pull Requests.
*   **Commits:** Adheres to the **Conventional Commits** specification (e.g., `feat(api): add new endpoint`). This is used to maintain a clear and semantic commit history.

### Coding Style:

*   **TypeScript:** The entire codebase is written in TypeScript with strict type safety.
*   **Linting:** ESLint is configured with rules from `@typescript-eslint/eslint-plugin` and `eslint-plugin-prettier`.
*   **Formatting:** Prettier is used for consistent code formatting.

### Testing:

*   **Framework:** Jest is used for testing, configured with `ts-jest` to work with TypeScript and ES modules.
*   **Test Files:** Tests are located in the `tests/` directory and also alongside the source files with `.test.ts` or `.spec.ts` suffixes (e.g., `src/scheduler/listing-scheduler.test.ts`).
*   **Coverage:** Code coverage is collected and can be found in the `coverage/` directory after running tests.

### Configuration:

*   Configuration is loaded from environment variables (`.env` file) and validated at runtime using `zod` schemas in `src/config.ts`. This ensures that the application starts with valid and type-safe configuration.

### Logging:

*   Structured logging is implemented using `winston`. Logs are written to the console and to files in the `logs/` directory.
