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
