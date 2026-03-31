# PLPresenter

PLPresenter is a lightweight Electron app that opens a web page in fullscreen and auto-scrolls it for presenter or kiosk scenarios.

It is designed for pages that scroll either on the main window or inside nested scroll containers. 

Nothing facing, just a small utility for a specific use case :-) 

## Features

- Fullscreen page presentation mode
- Configurable scroll speed (px/s)
- Optional cycle mode (scroll back to top and continue)
- Fast animated rewind in cycle mode (fixed at `3000 px/s`)
- URL validation before start (`http`/`https`)
- `Esc` to exit scroller and return to config window
- Cross-platform packaging for macOS (`dmg`) and Windows (`nsis`)

## License

MIT (or your preferred license).

