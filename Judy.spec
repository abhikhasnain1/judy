# Build: python -m PyInstaller Judy.spec --distpath <dist folder> --workpath <build folder>
from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_data_files, collect_dynamic_libs, collect_submodules, copy_metadata

root = Path(SPECPATH)
datas = [(str(root / 'ui'), 'ui'), (str(root / 'vendor'), 'vendor'), (str(root / 'sample.txt'), '.'), (str(root / 'LICENSE'), '.'), (str(root / 'THIRD-PARTY-NOTICES.md'), '.'), (str(root / 'studio' / 'model_catalog.json'), 'studio')]
binaries = []
hiddenimports = ['download_models', 'PySide6.QtMultimedia', 'scipy.signal', 'accelerate', 'pysbd', 'charset_normalizer', 'transformers.models.qwen3_5',
                 'transformers.models.deberta_v2', 'transformers.models.rt_detr', 'transformers.models.rt_detr_v2',
                 'transformers.models.auto.modeling_auto', 'transformers.models.auto.tokenization_auto',
                 'transformers.models.grounding_dino', 'sklearn.decomposition', 'sklearn.manifold', 'sklearn.cluster', 'sklearn.feature_extraction.text']
for package in ['gliclass', 'docling', 'docling_core', 'docling_ibm_models', 'rapidocr', 'onnxruntime']:
    d, b, h = collect_all(package)
    datas += d
    binaries += b
    hiddenimports += h
# Finding things in text. The optional server and training parts of GLiNER are left out.
hiddenimports += collect_submodules('gliner', filter=lambda name: not name.startswith(('gliner.serve', 'gliner.training'))) + collect_submodules('google.protobuf') + ['transformers.convert_slow_tokenizer']
datas += collect_data_files('gliner') + copy_metadata('gliner')
d, b, h = collect_all('sentencepiece')
datas += d
binaries += b
hiddenimports += h
# Parquet export. pandas loads pyarrow by name, so it has to be listed here.
hiddenimports += collect_submodules('pyarrow', filter=lambda name: '.tests' not in name and '.include' not in name) + ['pandas.io.parquet']
binaries += collect_dynamic_libs('pyarrow')
datas += collect_data_files('transformers', include_py_files=True)
datas += copy_metadata('transformers')
datas += copy_metadata('torch')
datas += copy_metadata('huggingface_hub')
datas += copy_metadata('safetensors')
datas += copy_metadata('tokenizers')
a = Analysis([str(root / 'desktop.py')], pathex=[str(root)], binaries=binaries, datas=datas,
             hiddenimports=hiddenimports, hookspath=[], runtime_hooks=[],
             excludes=['PyQt5','PyQt6','PySide2','tkinter','tensorflow','jax','jaxlib','matplotlib.tests','IPython','notebook'],
             noarchive=False)
# Diagnostics are optional source modules; their dependencies are already in the application graph.
a.datas.append(('studio/verify.py', str(root / 'studio' / 'verify.py'), 'DATA'))
# Qt uses Windows' ICU API. An unrelated Poppler directory on PATH can otherwise
# shadow it with an incompatible ICU DLL during dependency discovery.
a.binaries = [entry for entry in a.binaries if entry[0].lower() != 'icuuc.dll']
import docling_parse
pdf_resources = Path(docling_parse.__file__).parent / 'pdf_resources'
for asset in pdf_resources.rglob('*'):
    if asset.is_file():
        a.datas.append(('docling_parse/pdf_resources/' + asset.relative_to(pdf_resources).as_posix(), str(asset), 'DATA'))
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name='Judy', icon=str(root / 'ui' / 'icon.ico'), debug=False,
          bootloader_ignore_signals=False, strip=False, upx=False, console=False)
coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=False, name='Judy')
