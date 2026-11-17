import copy, json
from PIL import Image
import pytest
from studio.media import import_images, import_video, media_chunks
from studio.catalog import register, registry
from studio.core import Studio, DEFAULT_CONFIG
from test_core import StubModels, await_status


def test_images_natural_order_and_managed_copy(tmp_path):
    paths=[]
    for n in [10,2,1]:
        p=tmp_path/f'frame{n}.png';Image.new('RGB',(3000,1000),'red').save(p);paths.append(str(p))
    root=tmp_path/'media';doc=import_images(paths,root)
    assert [x['name'] for x in doc['items']]==['frame1.png','frame2.png','frame10.png']
    assert doc['items'][0]['width']==2048
    assert all((root/x['image']).is_file() for x in doc['items'])
    assert [x['position'] for x in media_chunks(doc)]==[0,50,100]


def test_video_sampling_and_bounds(tmp_path):
    import cv2
    import numpy as np
    path=tmp_path/'video.avi'
    writer=cv2.VideoWriter(str(path),cv2.VideoWriter_fourcc(*'MJPG'),10,(80,60))
    assert writer.isOpened()
    for i in range(30):writer.write(np.full((60,80,3),i*8,dtype=np.uint8))
    writer.release()
    doc=import_video(path,tmp_path/'media',interval=.5,start=.5,end=2)
    assert [x['frame'] for x in doc['items']]==[5,10,15]
    assert [x['timestamp'] for x in doc['items']]==[.5,1,1.5]
    with pytest.raises(ValueError):import_video(path,tmp_path/'media',interval=0)
    with pytest.raises(ValueError):import_video(path,tmp_path/'media',start=10)


def test_model_registry_architecture(tmp_path):
    folder=tmp_path/'weights';folder.mkdir();(folder/'config.json').write_text('{"model_type":"siglip2"}');(folder/'model.safetensors').touch()
    key=register(tmp_path/'registry',{'source':'local','path':str(folder),'adapter':'clip','name':'Visual'})
    assert registry(tmp_path/'registry')[key]['modalities']==['images','video']
    with pytest.raises(ValueError,match='incompatible'):register(tmp_path/'registry',{'source':'local','path':str(folder),'adapter':'nli'})
    with pytest.raises(ValueError):register(tmp_path,{'source':'hub','repo':'https://bad/id','adapter':'clip'})


def test_media_job_compatibility_and_layout_persistence(tmp_path):
    class VisionStub(StubModels):
        def prepare(self,text,config,context='',image=None):
            assert image.is_file()
            return {'count':20}
    studio=Studio(tmp_path/'data');studio.models=VisionStub()
    model=studio.root/'models'/'knowline';model.mkdir();(model/'ready.json').write_text('{}')
    image=tmp_path/'image.png';Image.new('RGB',(64,64),'red').save(image)
    doc=studio.call('import_images',{'paths':[str(image)]})
    config=copy.deepcopy(DEFAULT_CONFIG);config['model']='gliclass'
    with pytest.raises(ValueError,match='does not support'):studio.start({'document_id':doc['id'],'config':config})
    config['model']='knowline';job=studio.start({'document_id':doc['id'],'config':config});done=await_status(studio,job['id'],{'complete','error'})
    assert done['status']=='complete',done['message']
    assert done['chunks'][0]['image'] and len(done['results'])==1
    view={'cards':[{'type':'area','palette':'ember'}]};studio.call('save_view',{'id':job['id'],'view':view});studio.close()
    reopened=Studio(studio.root);assert reopened.call('job',{'id':job['id']})['view']==view;reopened.close()
