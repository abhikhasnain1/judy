# Third-party notices

Judy is released under the MIT License (see `LICENSE`). It includes, or downloads when you ask for them, the open-source components and public-domain material listed here. Each keeps its own license.

## Main components

- **Qt and PySide6** 6.12: LGPL-3.0. Judy uses Qt as separate, dynamically linked libraries in the installed `_internal` folder, so you can replace them with compatible Qt libraries. Qt source code and license details: https://code.qt.io/ and https://www.qt.io/licensing/open-source-lgpl-obligations . Qt WebEngine includes Chromium and its third-party dependencies, whose notices come with the PySide6 WebEngine distribution.
- **Apache ECharts** 6.1.0: Apache-2.0. License in `ui/vendor/ECHARTS-LICENSE.txt`.
- **Manrope** variable font: SIL Open Font License 1.1. License in `ui/vendor/MANROPE-LICENSE.txt`.
- **PyTorch**: BSD-3-Clause. https://github.com/pytorch/pytorch
- **Hugging Face Transformers**: Apache-2.0. https://github.com/huggingface/transformers
- **Docling**: MIT. https://github.com/docling-project/docling
- **GLiClass**: Apache-2.0. https://github.com/Knowledgator/GLiClass
- **GLiNER**: Apache-2.0. https://github.com/urchade/GLiNER
- **OpenCV** (video frames): Apache-2.0. The codecs available depend on the bundled OpenCV and FFmpeg build.
- **PyInstaller** (packaging): GPL-2.0 with an exception that allows bundling applications under their own licenses. https://pyinstaller.org/
- Dashboard UI: GridStack 12.4.2 (MIT), SortableJS 1.15.6 (MIT), and Shoelace 2.20.1 (MIT). Their full licenses are in `ui/vendor`. The UI bundle also includes Lit, Floating UI, and Shoelace support dependencies; corresponding installed package license files are collected in `ui/vendor/framework-licenses`. Versions and package integrity hashes are pinned in `ui-build/package-lock.json`. These packages are bundled locally, not requested at runtime.

`vendor/knowline_server.py` and `vendor/knowline_layout.py` are unmodified copies from the KnowLine 4B Gen5.5 release, licensed MIT in their source headers. The server's rendering and scoring code credits llm2jev 0.6.1 (MIT, Copyright 2026 AnyJev contributors), and the layout credits FlexDM (MIT). Judy uses only their rendering and label helpers; the bundled HTTP server is never started.

## Models Judy downloads on request

Models are not part of the installer. Judy downloads each one from its public Hugging Face page the first time you choose it.

| Model | Used for | License |
|---|---|---|
| KnowLine 4B Gen5.5 (PelaAI/KnowLine-4B-Gen5.5) | Rubric scoring of text, images and video frames | Apache-2.0 |
| GLiClass Edge (knowledgator/gliclass-v4-edge) | Fast text classification | Apache-2.0 |
| GLiClass Vision 2B (knowledgator/gliclass-v4-2b) | Text and image classification | Apache-2.0 |
| SigLIP 2 Base (google/siglip2-base-patch16-224) | Image classification and image search | Apache-2.0 |
| CLAP (laion/clap-htsat-fused) | Audio classification | Apache-2.0 |
| DeBERTa v3 zero-shot (MoritzLaurer/deberta-v3-base-zeroshot-v2.0) | Text classification | MIT |
| GLiNER Medium v2.1 (urchade/gliner_medium-v2.1) | Finding names and places in text | Apache-2.0 |
| Grounding DINO Tiny (IDEA-Research/grounding-dino-tiny) | Finding objects in pictures | Apache-2.0 |
| BGE Small English v1.5 (BAAI/bge-small-en-v1.5) | Search, similarity maps and claim checking | MIT |
| Docling layout model (docling-project/docling-layout-heron) and RapidOCR | Reading PDFs and scanned pages | Apache-2.0 |

Models you add yourself keep their own licenses; check them on the model's page.

## Sample story

The built-in sample story is "The Tell-Tale Heart" by Edgar Allan Poe (1843), public domain, from Project Gutenberg eBook #2148 (https://www.gutenberg.org/ebooks/2148). The Gutenberg header and licence were removed and the text is otherwise unchanged.

## Material shown in the built-in guide

The pictures in Judy's guide show Judy working on public-domain and CC0 material:

- Novels from Project Gutenberg: The War of the Worlds (H. G. Wells), The Adventures of Sherlock Holmes (Arthur Conan Doyle), and From the Earth to the Moon (Jules Verne). Public domain in the USA.
- The Report of the Presidential Commission on the Space Shuttle Challenger Accident, Volume 1 (1986), via the NASA Technical Reports Server. Public domain.
- Vehicle safety complaints from the US National Highway Traffic Safety Administration (NHTSA). Public domain.
- Photographs from the US National Park Service (NPGallery), NASA's Image and Video Library, and Wikimedia Commons (CC0). Public domain or CC0.
- NASA footage of the Artemis I launch. Public domain.
- Field recordings and music from the Internet Archive (CC0 and Public Domain Mark) and the National Park Service. Public domain or CC0.

## Bundled Python packages

The installed app contains these Python packages. Versions are those in this build.

| Package | Version | License |
|---|---|---|
| accelerate | 1.12.0 | Apache Software License |
| aiofiles | 24.1.0 | Apache Software License |
| aiohappyeyeballs | 2.6.1 | Python Software Foundation License |
| aiohttp | 3.13.2 | Apache-2.0 AND MIT |
| aiosignal | 1.4.0 | Apache Software License |
| annotated-doc | 0.0.4 | MIT |
| annotated-types | 0.7.0 | MIT License |
| antlr4-python3-runtime | 4.9.3 | BSD |
| anyio | 4.12.0 | MIT |
| arrow | 1.4.0 | Apache Software License |
| asgiref | 3.11.1 | BSD License |
| async-timeout | 5.0.1 | Apache Software License |
| attrs | 25.4.0 | MIT |
| bcrypt | 5.0.0 | Apache Software License |
| beautifulsoup4 | 4.14.3 | MIT License |
| bleach | 6.3.0 | Apache Software License |
| blinker | 1.9.0 | MIT License |
| blis | 1.3.3 | BSD License |
| brotli | 1.2.0 | MIT |
| catalogue | 2.0.10 | MIT License |
| certifi | 2025.11.12 | Mozilla Public License 2.0 (MPL 2.0) |
| cffi | 2.0.0 | MIT |
| charset-normalizer | 3.4.4 | MIT |
| click | 8.5.1 | BSD-3-Clause |
| cloudpathlib | 0.25.0 | MIT License |
| colorama | 0.4.6 | BSD License |
| coloredlogs | 15.0.1 | MIT License |
| colorlog | 6.10.1 | MIT License |
| comm | 0.2.3 | BSD License |
| confection | 1.3.3 | MIT License |
| contourpy | 1.3.3 | BSD License |
| cryptography | 46.0.5 | Apache-2.0 OR BSD-3-Clause |
| cycler | 0.12.1 | BSD License |
| cymem | 2.0.13 | MIT License |
| debugpy | 1.8.17 | MIT License |
| defusedxml | 0.7.1 | Python Software Foundation License |
| dill | 0.4.0 | BSD License |
| distro | 1.9.0 | Apache Software License |
| doclang | 0.9.0 | Apache-2.0 |
| docling | 2.64.1 | MIT |
| docling-core | 2.106.0 | MIT |
| docling-ibm-models | 4.0.4 | MIT |
| docling-parse | 7.25.0 | MIT |
| docling-slim | 2.149.0 | MIT |
| et_xmlfile | 2.0.0 | MIT License |
| exceptiongroup | 1.3.1 | MIT License |
| Faker | 38.2.0 | MIT License |
| fastapi | 0.135.2 | MIT |
| fastjsonschema | 2.21.2 | BSD License |
| ffmpy | 1.0.0 | MIT |
| filelock | 3.20.0 | Unlicense |
| filetype | 1.2.0 | MIT License |
| Flask | 3.1.2 | BSD-3-Clause |
| flatbuffers | 25.9.23 | Apache Software License |
| fqdn | 1.5.1 | Mozilla Public License 2.0 (MPL 2.0) |
| frozenlist | 1.8.0 | Apache-2.0 |
| fsspec | 2025.12.0 | BSD-3-Clause |
| gliclass | 0.1.22 | Apache-2.0 |
| gliner | 0.2.30 | Apache-2.0 |
| google-api-core | 2.30.0 | Apache Software License |
| google-auth | 2.49.1 | Apache Software License |
| google-cloud-core | 2.5.0 | Apache Software License |
| google-cloud-storage | 3.10.1 | Apache Software License |
| google-crc32c | 1.8.0 | Apache-2.0 |
| google-genai | 1.68.0 | Apache-2.0 |
| google-resumable-media | 2.8.0 | Apache Software License |
| googleapis-common-protos | 1.72.0 | Apache Software License |
| gradio | 6.10.0 | Apache-2.0 |
| gradio_client | 2.4.0 | Apache-2.0 |
| greenlet | 3.3.0 | MIT AND Python-2.0 |
| groovy | 0.1.2 | MIT License |
| grpcio | 1.76.0 | Apache Software License |
| h11 | 0.16.0 | MIT License |
| hf-gradio | 0.3.0 | Apache-2.0 |
| hf-xet | 1.8.0 | Apache-2.0 |
| httpcore | 1.0.9 | BSD-3-Clause |
| httptools | 0.7.1 | MIT |
| httpx | 0.28.1 | BSD License |
| huggingface_hub | 1.33.0 | Apache Software License |
| humanfriendly | 10.0 | MIT License |
| idna | 3.11 | BSD-3-Clause |
| importlib_metadata | 8.7.0 | Apache Software License |
| importlib_resources | 6.5.2 | Apache Software License |
| iniconfig | 2.3.0 | MIT |
| ipykernel | 7.1.0 | BSD-3-Clause |
| ipywidgets | 8.1.8 | BSD License |
| isoduration | 20.11.0 | ISC License (ISCL) |
| itsdangerous | 2.2.0 | BSD License |
| Jinja2 | 3.1.6 | BSD License |
| jiter | 0.13.0 | MIT License |
| joblib | 1.5.3 | BSD-3-Clause |
| jsonpointer | 3.0.0 | BSD License |
| jsonschema | 4.25.1 | MIT |
| jsonschema-specifications | 2025.9.1 | MIT |
| jupyter_client | 8.6.3 | BSD License |
| jupyter_core | 5.9.1 | BSD-3-Clause |
| jupyterlab_pygments | 0.3.0 | BSD License |
| kiwisolver | 1.4.9 | BSD License |
| langcodes | 3.5.1 | MIT License |
| lark | 1.3.1 | MIT License |
| latex2mathml | 3.78.1 | MIT License |
| lxml | 6.0.2 | BSD-3-Clause |
| mail-parser | 4.10.0 | Apache-2.0 |
| markdown-it-py | 4.0.0 | MIT License |
| marko | 2.2.1 | MIT |
| MarkupSafe | 3.0.3 | BSD-3-Clause |
| matplotlib | 3.10.7 | Python Software Foundation License |
| matplotlib-inline | 0.2.1 | BSD-3-Clause |
| mdurl | 0.1.2 | MIT License |
| mistune | 3.1.4 | BSD License |
| more-itertools | 10.8.0 | MIT |
| mpire | 2.10.2 | MIT License |
| mpmath | 1.3.0 | BSD License |
| multidict | 6.7.0 | Apache License 2.0 |
| multiprocess | 0.70.18 | BSD License |
| murmurhash | 1.0.15 | MIT License |
| nbclient | 0.10.2 | BSD License |
| nbconvert | 7.16.6 | BSD License |
| nbformat | 5.10.4 | BSD License |
| nest-asyncio | 1.6.0 | BSD License |
| networkx | 3.6.1 | BSD-3-Clause |
| numpy | 2.2.6 | BSD License |
| olefile | 0.47 | BSD License |
| omegaconf | 2.3.0 | BSD License |
| onnxruntime | 1.20.1 | MIT License |
| openai | 2.21.0 | Apache Software License |
| opencv-python | 4.12.0.88 | Apache Software License |
| opencv-python-headless | 5.0.0.93 | Apache Software License |
| openpyxl | 3.1.5 | MIT License |
| opentelemetry-api | 1.39.0 | Apache-2.0 |
| opentelemetry-exporter-otlp-proto-common | 1.39.0 | Apache-2.0 |
| opentelemetry-exporter-otlp-proto-grpc | 1.39.0 | Apache-2.0 |
| opentelemetry-proto | 1.39.0 | Apache-2.0 |
| opentelemetry-sdk | 1.39.0 | Apache-2.0 |
| opentelemetry-semantic-conventions | 0.60b0 | Apache-2.0 |
| orjson | 3.11.5 | Apache-2.0 OR MIT |
| packaging | 25.0 | Apache Software License; BSD License |
| pandas | 2.3.3 | BSD License |
| pandocfilters | 1.5.1 | BSD License |
| pillow | 11.3.0 | MIT-CMU |
| platformdirs | 4.5.1 | MIT |
| pluggy | 1.6.0 | MIT License |
| polyfactory | 3.1.0 | MIT License |
| preshed | 3.0.13 | MIT License |
| propcache | 0.4.1 | Apache Software License |
| protobuf | 6.33.2 | 3-Clause BSD License |
| psutil | 7.1.3 | BSD-3-Clause |
| pyarrow | 26.0.1 | Apache-2.0 |
| pyasn1 | 0.6.1 | BSD License |
| pyasn1_modules | 0.4.2 | BSD License |
| pyclipper | 1.4.0 | MIT License |
| pycparser | 2.23 | BSD License |
| pydantic | 2.12.5 | MIT |
| pydantic-settings | 2.16.2 | MIT |
| pydantic_core | 2.41.5 | MIT |
| pydub | 0.25.1 | MIT License |
| Pygments | 2.19.2 | BSD License |
| pylatexenc | 2.10 | MIT License |
| pyparsing | 3.2.5 | MIT |
| pypdfium2 | 4.30.0 | (Apache-2.0 OR BSD-3-Clause) AND LicenseRef-PdfiumThirdParty |
| pyreadline3 | 3.5.4 | BSD License |
| pysbd | 0.3.4 | MIT License |
| PySide6 | 6.12.0 | LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only |
| PySide6_Addons | 6.12.0 | LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only |
| PySide6_Essentials | 6.12.0 | LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only |
| PySide6_Pdf | 6.12.0.140 | LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only |
| PySide6_WebEngine | 6.12.0.140 | LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only |
| pytesseract | 0.3.13 | Apache Software License |
| pytest | 9.1.1 | MIT |
| python-dateutil | 2.9.0.post0 | BSD License; Apache Software License |
| python-docx | 1.2.0 | MIT License |
| python-dotenv | 1.2.4 | BSD-3-Clause |
| python-multipart | 0.0.22 | Apache-2.0 |
| python-oxmsg | 0.0.2 | MIT License |
| python-pptx | 1.0.2 | MIT License |
| pytz | 2025.2 | MIT License |
| pywin32 | 311 | Python Software Foundation License |
| PyYAML | 6.0.3 | MIT License |
| pyzmq | 27.1.0 | BSD License |
| rapidocr | 3.10.0 | Apache-2.0 |
| referencing | 0.37.0 | MIT |
| regex | 2025.11.3 | Apache-2.0 AND CNRI-Python |
| requests | 2.34.2 | Apache Software License |
| rfc3339-validator | 0.1.4 | MIT License |
| rfc3986-validator | 0.1.1 | MIT License |
| rfc3987-syntax | 1.1.0 | MIT |
| rich | 14.2.0 | MIT License |
| rpds-py | 0.30.0 | MIT |
| rsa | 4.9.1 | Apache Software License |
| rtree | 1.4.1 | MIT |
| safehttpx | 0.1.7 | MIT License |
| safetensors | 0.7.0 | Apache Software License |
| scikit-learn | 1.8.0 | BSD-3-Clause |
| scipy | 1.16.3 | BSD License |
| semantic-version | 2.10.0 | BSD License |
| semchunk | 2.2.2 | MIT License |
| sentencepiece | 0.2.1 | Apache-2.0 |
| setuptools | 80.9.0 | MIT |
| shapely | 2.1.2 | BSD License |
| shellingham | 1.5.4 | ISC License (ISCL) |
| shiboken6 | 6.12.0 | LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only |
| simplejson | 3.20.2 | MIT License; Academic Free License (AFL) |
| six | 1.17.0 | MIT License |
| smart_open | 8.0.1 | MIT License |
| sniffio | 1.3.1 | MIT License; Apache Software License |
| soupsieve | 2.8 | MIT |
| spacy | 3.8.16 | MIT License |
| SQLAlchemy | 2.0.44 | MIT |
| srsly | 2.5.3 | MIT License |
| starlette | 0.52.1 | BSD-3-Clause |
| sympy | 1.14.0 | BSD License |
| tabulate | 0.9.0 | MIT License |
| thinc | 8.3.13 | MIT License |
| threadpoolctl | 3.6.0 | BSD License |
| tinycss2 | 1.4.0 | BSD License |
| tokenizers | 0.22.1 | Apache Software License |
| tomlkit | 0.13.3 | MIT License |
| torch | 2.9.1+cu128 | BSD-3-Clause |
| torchaudio | 2.9.1+cu128 | BSD License |
| torchvision | 0.24.1+cu128 | BSD |
| tornado | 6.5.2 | Apache Software License |
| tqdm | 4.67.1 | MIT License; Mozilla Public License 2.0 (MPL 2.0) |
| traitlets | 5.14.3 | BSD License |
| transformers | 5.12.1 | Apache 2.0 License |
| tree-sitter | 0.25.2 | MIT License |
| tree-sitter-c | 0.24.1 | MIT License |
| tree-sitter-javascript | 0.25.0 | MIT |
| tree-sitter-python | 0.25.0 | MIT |
| tree-sitter-typescript | 0.23.2 | MIT License |
| typer | 0.19.2 | MIT License |
| typing-inspection | 0.4.2 | MIT |
| typing_extensions | 4.15.0 | PSF-2.0 |
| tzdata | 2025.2 | Apache Software License |
| uri-template | 1.3.0 | MIT License |
| urllib3 | 1.26.6 | MIT License |
| uvicorn | 0.38.0 | BSD-3-Clause |
| wasabi | 1.1.3 | MIT |
| watchfiles | 1.1.1 | MIT License |
| wcwidth | 0.2.14 | MIT License |
| weasel | 1.0.0 | MIT License |
| webcolors | 25.10.0 | BSD License |
| webencodings | 0.5.1 | BSD License |
| websockets | 15.0.1 | BSD License |
| Werkzeug | 3.1.5 | BSD-3-Clause |
| wrapt | 2.4.0 | BSD-2-Clause |
| xlrd | 2.0.2 | BSD License |
| xlsxwriter | 3.2.9 | BSD License |
| yarl | 1.22.0 | Apache Software License |
| zipp | 3.23.0 | MIT |
| zstandard | 0.25.0 | BSD-3-Clause |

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
