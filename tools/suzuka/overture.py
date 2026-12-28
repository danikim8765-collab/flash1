"""Cuts the neighbourhood of the circuit out of Overture Maps (S3, open): python -I overture.py outdir"""
import sys, os, time, concurrent.futures as cf
import pyarrow as pa, pyarrow.parquet as pq, pyarrow.dataset as ds, pyarrow.compute as pc
from pyarrow import fs
REL='release/2026-12-16.0'; B=(136.505,34.825,136.560,34.862)
px=os.environ.get('HTTPS_PROXY')
from urllib.parse import urlparse
u=urlparse(px); po={'scheme':u.scheme,'host':u.hostname,'port':u.port}
if u.username: po.update(username=u.username,password=u.password)
s3=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=po,tls_ca_file_path='/root/.ccr/ca-bundle.crt')
out=sys.argv[1]
def get(theme,ty):
    t=time.time(); base=f'overturemaps-us-west-2/{REL}/theme={theme}/type={ty}/'
    files=[f.path for f in s3.get_file_info(fs.FileSelector(base)) if f.path.endswith('.parquet')]
    got=[]
    def one(p):
        f=pq.ParquetFile(s3.open_input_file(p)); md=f.metadata; names=[md.schema.column(i).path for i in range(md.num_columns)]
        ix={k:names.index('bbox.'+k) for k in('xmin','xmax','ymin','ymax')}; r=[]
        for g in range(md.num_row_groups):
            rg=md.row_group(g); st={k:rg.column(i).statistics for k,i in ix.items()}
            if any(v is None or not v.has_min_max for v in st.values()): r.append(g); continue
            if st['xmin'].min<=B[2] and st['xmax'].max>=B[0] and st['ymin'].min<=B[3] and st['ymax'].max>=B[1]: r.append(g)
        if not r: return None
        tb=f.read_row_groups(r); bb=tb['bbox'].combine_chunks()
        m=pc.and_(pc.and_(pc.less_equal(bb.field('xmin'),B[2]),pc.greater_equal(bb.field('xmax'),B[0])),pc.and_(pc.less_equal(bb.field('ymin'),B[3]),pc.greater_equal(bb.field('ymax'),B[1])))
        tb=tb.filter(m); return tb if tb.num_rows else None
    with cf.ThreadPoolExecutor(24) as ex: got=[x for x in ex.map(one,files) if x is not None]
    tb=pa.concat_tables(got,promote_options='permissive') if got else None
    if tb is not None: pq.write_table(tb,f'{out}/ov_{theme}_{ty}.parquet')
    print(theme,ty,len(files),'files',tb and tb.num_rows,round(time.time()-t),'s',flush=True)
for a in [('base','land'),('base','land_use'),('base','infrastructure'),('transportation','segment'),('buildings','building'),('buildings','building_part'),('base','land_cover'),('base','water')]:
    get(*a)
