# Third-party notices

This application includes or uses these open-source components:

- Apache ECharts 6.1.0 — Apache 2.0. License bundled in `ui/vendor/ECHARTS-LICENSE.txt`.
- Manrope variable font — SIL Open Font License 1.1. License bundled in `ui/vendor/MANROPE-LICENSE.txt`.
- PySide6 / Qt — LGPLv3/GPLv3/commercial licensing. This application uses the LGPL distribution as dynamically linked libraries; users may replace compatible Qt libraries. Qt source and license information: https://www.qt.io/licensing/open-source-lgpl-obligations and https://code.qt.io/ .
- Qt WebEngine includes Chromium and its third-party dependencies. Their notices accompany the PySide6 WebEngine distribution.
- Docling — MIT. https://github.com/docling-project/docling
- GLiClass — Apache 2.0. https://github.com/Knowledgator/GLiClass
- Hugging Face Transformers — Apache 2.0. https://github.com/huggingface/transformers
- PyTorch — BSD-style license. https://github.com/pytorch/pytorch
- PyInstaller — GPL with the application bundling exception. https://pyinstaller.org/
- pysbd — MIT. https://github.com/nipunsadvil/pySBD

`vendor/knowline_server.py` and `vendor/knowline_layout.py` are unmodified copies downloaded from the KnowLine 4B Gen5.5 release. Their source headers license them under MIT. The server's rendering/scoring code credits llm2jev 0.6.1 (MIT, Copyright 2026 AnyJev contributors); the layout credits FlexDM (MIT). Only rendering/label helpers are used; the bundled HTTP server is never launched.

KnowLine model weights: Apache 2.0, https://huggingface.co/PelaAI/KnowLine-4B-Gen5.5 . GLiClass Edge weights: Apache 2.0, https://huggingface.co/knowledgator/gliclass-v4-edge .

Original sample story “The last ferry” is included for testing and exploration.

SigLIP 2 Base model weights: Apache 2.0, https://huggingface.co/google/siglip2-base-patch16-224 . OpenCV is used for local video frame extraction. The selected codecs depend on the bundled OpenCV/FFmpeg build.


Dashboard UI: GridStack 12.4.2 (MIT), SortableJS 1.15.6 (MIT), and Shoelace 2.20.1 (MIT). Their full licenses are in `ui/vendor`. The UI bundle also includes Lit, Floating UI, and Shoelace support dependencies; corresponding installed package license files are collected in `ui/vendor/framework-licenses`. Versions and package integrity hashes are pinned in `ui-build/package-lock.json`. These packages are bundled locally, not requested at runtime.

## Pastel collection color palettes

These palettes use colors published by the sources below. Palettes with fewer than 20 colors are extended with blends and shades of their own colors. Color Hunt palettes are unnamed at the source, so their names here are Judy's own.

**Catppuccin** (MIT license, https://github.com/catppuccin/catppuccin)

- Catppuccin Latte: https://catppuccin.com/palette/
- Catppuccin Macchiato: https://catppuccin.com/palette/
- Catppuccin Mocha: https://catppuccin.com/palette/
- Catppuccin Frappé: https://catppuccin.com/palette/

**Pastel Color Palettes**

- Muted Pastel: https://www.pastelcolorpalettes.com/muted-pastel
- Rainbow Haze: https://www.pastelcolorpalettes.com/palettes/dusty
- Rainbow Drizzle: https://www.pastelcolorpalettes.com/palettes/dusty
- Petrichor Dreams: https://www.pastelcolorpalettes.com/palettes/dusty

**Lospec**

- Pxl.Party by Run: https://lospec.com/palette-list/pxlparty
- Fairydust 8 by Yousurname: https://lospec.com/palette-list/fairydust-8
- Iridescent Crystal by LostInIndigo: https://lospec.com/palette-list/iridescent-crystal
- Mulfok32 by mulfok: https://lospec.com/palette-list/mulfok32
- Vanilla Milkshake by Space Sandwich: https://lospec.com/palette-list/vanilla-milkshake
- Pastel Qt: https://lospec.com/palette-list/pastel-qt
- Hydrangea 11 by Dinchenix 🌿🌞: https://lospec.com/palette-list/hydrangea-11

**Color Hunt**

- Twilight Peach: https://colorhunt.co/palette/655d8a7897abd885a3fdceb9
- Sea Glass Plum: https://colorhunt.co/palette/bee5d3d6b0b18b5e833b5360
- Violet Honey: https://colorhunt.co/palette/624e888967b3cb80abe6d9a2
- Lilac Blush: https://colorhunt.co/palette/ffd5cdefbbcfc3aed68675a9
- Indigo Sand: https://colorhunt.co/palette/2a528a5d6ec79f71dbe9d498
- Berry Sorbet: https://colorhunt.co/palette/554994f675a8f29393ffccb3
- Harbor Cream: https://colorhunt.co/palette/726a95709fb0a0c1b8f4ebc1
- Rose Dusk: https://colorhunt.co/palette/f1d4d4ddb6c6ac8daf484c7f
- Wisteria Mist: https://colorhunt.co/palette/ebd9ddd8aed39182c4486989
- Desert Mauve: https://colorhunt.co/palette/716f81b97a95f6ae99f2e1c1
- Orchid Blush: https://colorhunt.co/palette/7f55b19b7ebdf49babffe1e0
- Periwinkle Rose: https://colorhunt.co/palette/696fc7a7aae1f5d3c4f2aebb
- Teal Blossom: https://colorhunt.co/palette/ffcbcbd291bcaacfcf679b9b
