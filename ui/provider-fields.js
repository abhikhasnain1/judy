/* Human-facing labels and editors for the provider's native inference settings. */
const providerField=(label,type,example,help='',extra={})=>({label,type,example,help,...extra});
const PROVIDER_FIELDS={
 dtype:providerField('Precision','select','bfloat16','Numeric format used for model weights.',{options:[['float32','Float32 · full precision'],['bfloat16','BFloat16'],['float16','Float16'],['auto','Checkpoint precision']]}),
 torch_dtype:providerField('Precision (legacy name)','select','bfloat16','Older checkpoints may use this parameter name.',{options:['float32','bfloat16','float16','auto']}),
 attn_implementation:providerField('Attention implementation','select','sdpa','Choose an attention backend supported by your checkpoint.',{options:[['sdpa','PyTorch SDPA'],['eager','Standard attention'],['flash_attention_2','Flash Attention 2'],['flash_attention_3','Flash Attention 3']]}),
 device_map:providerField('Weight placement','placement','auto','Distribute model layers across devices.'),
 max_memory:providerField('Memory limits','object',{'cpu':'16GiB','0':'8GiB'},'One memory budget per device. Use cpu or a GPU number.',{itemType:'string',keyExample:'cpu',valueExample:'16GiB'}),
 low_cpu_mem_usage:providerField('Reduce loading memory','boolean',true,'Use the provider’s lower-memory loading path.'),
 quantization_config:providerField('Quantization','object',{load_in_4bit:true,bnb_4bit_quant_type:'nf4'},'Checkpoint-supported quantization options. Optional runtime dependencies may be required.'),
 use_safetensors:providerField('Use safetensors','boolean',true,'Load safetensors weights when available.'),
 ignore_mismatched_sizes:providerField('Allow mismatched weight sizes','boolean',false,'Leave off to reject incompatible checkpoint shapes.'),
 variant:providerField('Weight variant','string','fp16','Optional checkpoint weight filename suffix.'),
 subfolder:providerField('Checkpoint subfolder','string','model','Folder inside the selected local checkpoint.'),
 use_fast:providerField('Fast tokenizer','boolean',true,'Use the optimized tokenizer when the checkpoint provides one.'),
 padding_side:providerField('Padding side','select','right','Which side receives padding tokens.',{options:['left','right']}),
 truncation_side:providerField('Tokenizer truncation side','select','right','Tokenizer preference; Judy still rejects oversized inputs without truncating them.',{options:['left','right']}),
 model_max_length:providerField('Tokenizer limit','integer',2048,'Maximum sequence length reported by the tokenizer.',{min:1}),
 add_prefix_space:providerField('Prefix space','boolean',false,'Insert an initial space for tokenizers that require it.'),
 clean_up_tokenization_spaces:providerField('Clean up spaces','boolean',true,'Normalize spaces when decoding tokens.'),
 chat_template:providerField('Chat template','text','{{ messages[0].content }}','Optional tokenizer template override.'),
 min_pixels:providerField('Minimum image pixels','integer',65536,'Lower image-resolution bound.',{min:1}),
 max_pixels:providerField('Maximum image pixels','integer',786432,'Upper image-resolution bound.',{min:1}),
 size:providerField('Image dimensions','object',{shortest_edge:65536,longest_edge:786432},'Use the dimensions or pixel bounds expected by this processor.',{keyExample:'shortest_edge',itemType:'integer',valueExample:65536}),
 do_resize:providerField('Resize images','boolean',true,'Resize inputs using the processor’s dimensions.'),
 do_rescale:providerField('Rescale pixel values','boolean',true,'Apply the processor’s pixel scaling factor.'),
 do_normalize:providerField('Normalize images','boolean',true,'Normalize channels with their mean and standard deviation.'),
 image_mean:providerField('Channel means','array',[.5,.5,.5],'One value for each image channel.',{itemType:'number'}),
 image_std:providerField('Channel deviations','array',[.5,.5,.5],'One positive value for each image channel.',{itemType:'number',min:.000001}),
 max_classes:providerField('Maximum classes','integer',25,'Maximum number of classes in a provider batch.',{min:2}),
 max_length:providerField('Input token limit','integer',2048,'Token budget. Judy checks every input before classification.',{min:1}),
 classification_type:providerField('Classification mode','select','single-label','Choose one winning label or independent label scores.',{options:[['single-label','Single label'],['multi-label','Multiple labels']]}),
 progress_bar:providerField('Provider progress log','boolean',false,'Write the provider’s progress bar to the local log.'),
 label_separator:providerField('Hierarchy separator','string','.','Character separating levels of hierarchical labels.'),
 header:providerField('Question header','boolean',false,'Place the question before the source material.'),
 header_min_questions:providerField('Header minimum questions','integer',1,'Only show a header at or above this question count.',{min:1}),
 read_twice:providerField('Read twice','boolean',true,'Repeat short text inputs before scoring.'),
 twice_max_tokens:providerField('Read-twice token limit','integer',3000,'Repeat only when the first reading fits this budget.',{min:1}),
 rotations:providerField('Option rotations','array',[0,1],'Score these cyclic label offsets and average the results. Zero keeps the original order.',{itemType:'integer',min:0}),
 add_special_tokens:providerField('Special tokens','boolean',false,'Include the tokenizer’s beginning/end markers.'),
 padding:providerField('Padding','select',false,'Pad to the longest item or a fixed token limit.',{options:[[false,'No padding'],['longest','Longest item'],['max_length','Token limit']]}),
 pad_to_multiple_of:providerField('Padding multiple','integer',8,'Round padded lengths up to this multiple.',{min:1}),
 resample:providerField('Image resampling','select',3,'Filter used when resizing images.',{options:[[0,'Nearest'],[2,'Bilinear'],[3,'Bicubic'],[1,'Lanczos']]}),
 rescale_factor:providerField('Pixel scale factor','number',.0039215686,'Multiplier applied to raw pixel values.',{min:0,step:'any'}),
 do_convert_rgb:providerField('Convert to RGB','boolean',true,'Convert source images into three color channels.'),
 threshold:providerField('Label threshold','number',.5,'Minimum score for a multiple-label prediction.',{min:0,max:1,step:.05}),
 batch_size:providerField('Provider batch size','integer',8,'Provider batch capacity. Judy currently submits one source item at a time.',{min:1}),
 num_workers:providerField('Input workers','integer',0,'Worker processes used by the provider input loader.',{min:0}),
 binary_output:providerField('Binary provider output','boolean',false,'Return serialized output where the selected pipeline supports it.'),
 examples:providerField('Classification examples','examples',[{text:'I loved the story.',labels:['Positive']}],'Add sample inputs and their matching provider labels.'),
 rac_examples:providerField('Retrieved examples','examples',[{text:'A quiet scene.',labels:['Calm']}],'Examples prepended by the provider’s retrieval helper.'),
 prompt:providerField('Task prompt override','text','Classify the sentiment of this passage.','Leave unset to use the criterion and target-boundary instructions from the sidebar.'),
 return_hierarchical:providerField('Hierarchical output','boolean',false,'Retain the provider’s label hierarchy in exported data.'),
 adapter_ids:providerField('Adapter IDs','array',['sentiment'],'Select installed adapters supported by this checkpoint.',{itemType:'string'}),
 hypothesis_template:providerField('Hypothesis template','text','This text is {}.','The {} placeholder is replaced by each class label.'),
 multi_label:providerField('Independent label scores','boolean',false,'Score each NLI class independently.'),
 output_attentions:providerField('Return attention weights','boolean',false,'Request native attention tensors from the model.'),
 output_hidden_states:providerField('Return hidden states','boolean',false,'Request hidden layer tensors from the model.'),
 return_dict:providerField('Named model output','boolean',true,'Judy’s classification adapters expect named output fields.'),
 use_cache:providerField('Reuse attention cache','boolean',false,'Use the model’s key/value cache where supported.'),
 logits_to_keep:providerField('Scored output positions','integer',1,'Retain logits for the last positions.',{min:1}),
 load_in_4bit:providerField('4-bit loading','boolean',false,'Load supported weights in four-bit precision.'),
 load_in_8bit:providerField('8-bit loading','boolean',false,'Load supported weights in eight-bit precision.'),
 bnb_4bit_quant_type:providerField('4-bit format','select','nf4','Quantization format.',{options:['nf4','fp4']}),
 bnb_4bit_use_double_quant:providerField('Double quantization','boolean',false,'Quantize the quantization constants.'),
 bnb_4bit_compute_dtype:providerField('Compute precision','select','bfloat16','Computation format for quantized weights.',{options:['float32','bfloat16','float16']}),
};
const PROVIDER_MANAGED=new Set(['self','args','kwargs','model','tokenizer','config','state_dict','pretrained_model_name_or_path','text','texts','text_pair','images','audio','labels','candidate_labels','return_tensors','input_ids','attention_mask','pixel_values','device','inputs','local_files_only','trust_remote_code','truncation']);
const providerHumanName=key=>key.replace(/_/g,' ').replace(/^./,s=>s.toUpperCase());
function providerDescriptor(group,key,signature=''){
 const descriptor={...(PROVIDER_FIELDS[key]||providerField(providerHumanName(key),'string','', 'Checkpoint-specific option.'))};
 const tail=signature.includes('=')?signature.slice(signature.indexOf('=')+1).trim():'';
 if(tail==='True'||tail==='False')descriptor.default=tail==='True';else if(tail==='None')descriptor.default=null;else if(tail&&Number.isFinite(Number(tail)))descriptor.default=Number(tail);else if(/^['"].*['"]$/.test(tail))descriptor.default=tail.slice(1,-1);
 if(!PROVIDER_FIELDS[key]){if(typeof descriptor.default==='boolean')descriptor.type='boolean';else if(typeof descriptor.default==='number')descriptor.type=Number.isInteger(descriptor.default)?'integer':'number';else if(/bool/.test(signature))descriptor.type='boolean';else if(/int/.test(signature))descriptor.type='integer';else if(/float/.test(signature))descriptor.type='number';else if(/List|list|Tuple|tuple/.test(signature))descriptor.type='array';else if(/Dict|dict/.test(signature))descriptor.type='object';}
 if(key==='max_length'){descriptor.example=providerCatalog.limit;descriptor.max=providerCatalog.limit;}
 if(group==='layout')Object.assign(descriptor,{default:({header:false,header_min_questions:1,read_twice:true,twice_max_tokens:3000,rotations:[0]})[key]});
 if(group==='pipeline'&&providerCatalog.adapter.startsWith('gliclass'))descriptor.default=({max_length:providerCatalog.limit,max_classes:25,classification_type:'single-label',progress_bar:false,label_separator:'.'})[key];
 if(group==='call'&&key==='threshold')descriptor.default=.5;
 if(group==='forward'&&key==='return_dict')descriptor.default=true;
 if(group==='tokenize'&&key==='add_special_tokens')descriptor.default=false;
 return descriptor;
}
