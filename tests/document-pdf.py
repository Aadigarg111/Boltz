from pypdf import PdfReader
from PIL import Image
import io
p=PdfReader('/tmp/boltz-test-document.pdf',strict=True)
assert len(p.pages)==2
assert p.metadata is None
for i,page in enumerate(p.pages):
    assert float(page.mediabox.width)==792 and float(page.mediabox.height)==612
    image=next(iter(page.images))
    img=Image.open(io.BytesIO(image.data)).convert('RGB')
    assert img.size==(100,80)
    r,g,b=img.getpixel((10,10))
    assert (b>220 and r<40 and g<40) if i==0 else (r>220 and g<40 and b<40)
print('PASS: independent PDF parser strict xref, page count, dimensions, and requested image order/colors')
