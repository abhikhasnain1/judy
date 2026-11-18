"""Provider inference configuration and discoverable API surfaces."""
from __future__ import annotations
import copy
import inspect
import json

GROUPS = {
    'load': ('Model weights', 'from_pretrained keyword arguments', {'attn_implementation': 'sdpa'}),
    'tokenizer': ('Tokenizer', 'AutoTokenizer.from_pretrained keyword arguments', {'padding_side': 'right'}),
    'processor': ('Processor', 'AutoProcessor.from_pretrained keyword arguments', {}),
    'pipeline': ('Pipeline', 'Classification pipeline constructor', {'classification_type': 'single-label'}),
    'layout': ('Prompt layout', 'KnowLine Layout and option rotations', {'read_twice': True, 'twice_max_tokens': 3000, 'rotations': [0]}),
    'tokenize': ('Tokenization', 'Tokenizer.encode keyword arguments; truncation stays disabled', {'add_special_tokens': False}),
    'process': ('Image processing', 'Processor call keyword arguments', {'do_resize': True}),
    'call': ('Classification', 'Provider pipeline call keyword arguments', {'threshold': 0.5}),
    'forward': ('Model forward', 'Native model.forward keyword arguments', {'output_attentions': False}),
}
SURFACES = {
    'knowline': ['load', 'tokenizer', 'processor', 'layout', 'tokenize', 'process', 'call', 'forward'],
    'gliclass': ['load', 'tokenizer', 'pipeline', 'call', 'forward'],
    'gliclass_vl': ['load', 'tokenizer', 'pipeline', 'call', 'forward'],
    'clip': ['load', 'processor', 'process', 'forward'],
    'clap': ['load', 'processor', 'process', 'forward'],
    'nli': ['load', 'tokenizer', 'pipeline', 'call', 'forward'],
    'llm': ['load', 'tokenizer', 'layout', 'tokenize', 'call', 'forward'],
    'systemone': ['call'],
    'openai': ['call'],
}
MANAGED = {'local_files_only': True, 'trust_remote_code': False, 'truncation': False,
           'texts': 'Imported chunks', 'images': 'Imported images / sampled frames', 'labels': 'Your classes',
           'audio': 'Not supported yet', 'return_tensors': 'pt', 'device': 'Run on selector'}


def validate_parameters(value, adapter=None):
    if value is None:
        return {}
    if not isinstance(value, dict) or len(json.dumps(value, allow_nan=False)) > 100000:
        raise ValueError('Provider settings must be a JSON object under 100 KB.')
    result = copy.deepcopy(value)
    for group, options in result.items():
        if group not in GROUPS or (adapter and group not in SURFACES[adapter]):
            raise ValueError(f'{group} is not a parameter stage for this engine.')
        if not isinstance(options, dict):
            raise ValueError(f'{group} must contain a JSON object.')
        for key in ('trust_remote_code', 'local_files_only', 'truncation'):
            if key in options:
                if options[key] is not MANAGED[key]:
                    raise ValueError(f'{key} stays {MANAGED[key]} in Judy.')
                options.pop(key)
        forbidden = set(options) & {'pretrained_model_name_or_path', 'model', 'tokenizer', 'config', 'state_dict', 'text', 'texts', 'text_pair', 'images', 'audio', 'labels', 'candidate_labels', 'return_tensors', 'input_ids', 'attention_mask', 'pixel_values', 'device', 'inputs'}
        if forbidden:
            raise ValueError(f'{group}: {", ".join(sorted(forbidden))} is supplied by Judy.')
    layout = result.get('layout', {})
    unknown = set(layout)-{'header', 'header_min_questions', 'read_twice', 'twice_max_tokens', 'rotations'}
    if unknown:
        raise ValueError('Unknown KnowLine layout setting: '+', '.join(sorted(unknown)))
    for key in ('header_min_questions', 'twice_max_tokens'):
        if key in layout and (type(layout[key]) is not int or layout[key] < 1):
            raise ValueError(f'{key} must be a positive integer.')
    for key in ('header', 'read_twice'):
        if key in layout and type(layout[key]) is not bool:
            raise ValueError(f'{key} must be true or false.')
    rotations = layout.get('rotations', [0])
    if not isinstance(rotations, list) or not 1 <= len(rotations) <= 20 or any(type(n) is not int or n < 0 for n in rotations):
        raise ValueError('rotations must contain 1–20 nonnegative integer offsets.')
    if adapter in ('knowline', 'llm') and set(result.get('call', {})) - {'batch_size'}:
        raise ValueError('For this engine, Classification takes only batch_size.')
    if adapter == 'systemone':
        call = result.get('call', {})
        unknown = set(call) - {'concurrency', 'timeout', 'model', 'resolution'}
        if unknown:
            raise ValueError('Unknown System One setting: ' + ', '.join(sorted(unknown)))
        if call.get('resolution', 'medium') not in ('low', 'medium', 'high', 'ultra_high'):
            raise ValueError('resolution must be low, medium, high or ultra_high.')
    if adapter == 'openai':
        call = result.get('call', {})
        unknown = set(call) - {'concurrency', 'timeout', 'samples', 'min_coverage', 'method', 'thinking', 'extra', 'model'}
        if unknown:
            raise ValueError('Unknown chat API setting: ' + ', '.join(sorted(unknown)))
        if call.get('method', 'auto') not in ('auto', 'top-k', 'sampled'):
            raise ValueError('method must be auto, top-k or sampled.')
        if call.get('thinking', 'off') not in ('off', 'default'):
            raise ValueError('thinking must be off or default.')
        if 'samples' in call and (type(call['samples']) is not int or not 1 <= call['samples'] <= 50):
            raise ValueError('samples must be 1-50.')
        if 'min_coverage' in call and (not isinstance(call['min_coverage'], (int, float)) or not 0 <= call['min_coverage'] <= 1):
            raise ValueError('min_coverage must be between 0 and 1.')
        if 'extra' in call and not isinstance(call['extra'], dict):
            raise ValueError('extra must be a JSON object of request fields.')
    for key in ('batch_size', 'num_workers', 'concurrency'):
        v = result.get('call', {}).get(key)
        if v is not None and (type(v) is not int or v < (0 if key == 'num_workers' else 1) or (key == 'concurrency' and v > 32)):
            raise ValueError(key+' must be a valid integer.')
    return result


def signature_fields(fn):
    try:
        return [str(p) for n, p in inspect.signature(fn).parameters.items() if n not in ('self', 'args', 'kwargs')]
    except (ValueError, TypeError):
        return []


def parameter_catalog(info, live=None):
    """Parameter groups for an engine. `live` holds call signatures read from the loaded checkpoint
    (by the model worker), replacing the static field lists where available."""
    adapter = info['adapter']
    fields = {
        'load': ['dtype', 'torch_dtype', 'attn_implementation', 'device_map', 'max_memory', 'low_cpu_mem_usage', 'quantization_config', 'use_safetensors', 'ignore_mismatched_sizes', 'variant', 'subfolder', '**model configuration overrides'],
        'tokenizer': ['use_fast', 'padding_side', 'truncation_side', 'model_max_length', 'add_prefix_space', 'clean_up_tokenization_spaces', 'chat_template', '**tokenizer-specific options'],
        'processor': ['min_pixels', 'max_pixels', 'size', 'do_resize', 'do_rescale', 'do_normalize', 'image_mean', 'image_std', '**processor-specific options'],
        'pipeline': ['max_classes=25', f"max_length={info['limit']}", "classification_type='single-label'", 'progress_bar=False', "label_separator='.'"] if adapter.startswith('gliclass') else ['batch_size', 'num_workers', 'binary_output'],
        'layout': ['header=False', 'header_min_questions=1', 'read_twice=True', 'twice_max_tokens=3000', 'rotations=[0]'],
        'call': ['concurrency=4', 'timeout=120', 'model=None', "resolution=None  (Gemini images: low | medium | high | ultra_high)"] if adapter == 'systemone' else
                ["method='auto'  (top-k | sampled)", 'samples=5', 'min_coverage=0.5', "thinking='off'", 'concurrency=2', 'timeout=120',
                 'extra={}  (request fields passed through)', 'model=None'] if adapter == 'openai' else
                ['batch_size=1  (2 or more is faster; probabilities may shift by about 0.03)'] if adapter in ('knowline', 'llm') else ['threshold=0.5', 'batch_size=8', 'classification_type=None', 'rac_examples=None', 'examples=None', 'prompt=None', 'return_hierarchical=False', 'adapter_ids=None'] if adapter.startswith('gliclass') else ['hypothesis_template', 'multi_label=False', 'batch_size', 'num_workers'],
        'tokenize': ['add_special_tokens=False', 'padding=False', 'max_length', 'pad_to_multiple_of'],
        'process': ['do_resize', 'size', 'resample', 'do_rescale', 'rescale_factor', 'do_normalize', 'image_mean', 'image_std', 'do_convert_rgb', 'padding', 'max_length'],
        'forward': ['output_attentions=False', 'output_hidden_states=False', 'return_dict=True', '**checkpoint-specific arguments (load the engine to inspect)'],
    }
    for group, values in (live or {}).items():
        if group in fields and values:
            fields[group] = values
    return {'adapter': adapter, 'limit': info['limit'], 'managed': MANAGED,
            'groups': [{'id': k, 'name': GROUPS[k][0], 'description': GROUPS[k][1], 'example': GROUPS[k][2], 'fields': fields[k]} for k in SURFACES[adapter]]}
