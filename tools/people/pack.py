import gzip,json,struct,numpy as np
import os
A=os.environ['ARA3D_ASSETS']  # the assets folder of npm package ara3d-data, ending in /
T={'Uint32Array':'<u4','Float32Array':'<f4','Uint8Array':'u1','Uint16Array':'<u2','Int16Array':'<i2','Int32Array':'<i4'}
def load(p):
    b=gzip.decompress(open(A+p,'rb').read()); n=struct.unpack_from('<I',b,4)[0]; h=json.loads(b[8:8+n]); start=8+n
    return h['meta'],{a['name']:np.frombuffer(b,T[a['type']],a['length'],start+a['offset']).copy() for a in h['arrays']}
