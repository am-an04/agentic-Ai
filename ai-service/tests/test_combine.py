import io
import pandas as pd
import pytest
from fastapi.testclient import TestClient
import main


@pytest.fixture
def post(tmp_path, monkeypatch):
    monkeypatch.setattr(main, 'UPLOADS', tmp_path.resolve())
    client = TestClient(main.app)
    def run(files, key=None):
        for name, text in files.items():
            (tmp_path/name).write_text(text, encoding='utf8')
        return client.post('/api/combine', json=dict(paths=[str(tmp_path/f) for f in files],
            names=list(files), mode='join' if key else 'stack', key=key))
    return run


def test_stack(post, tmp_path):
    r = post({'jan.csv':'hour,total\n1,11\n','feb.tsv':'total\thour\n22\t2\n',
              'mar.json':'[{"total":33,"hour":3}]'})
    assert r.status_code == 200
    df = pd.read_csv(io.BytesIO(r.content))
    assert df.total.tolist() == [11, 22, 33]
    assert df.source_file.tolist() == ['jan.csv','feb.tsv','mar.json']
    path = tmp_path/'combined.csv'
    path.write_bytes(r.content)
    assert main.profile_dataset(str(path))['row_count'] == 3


def test_join(post):
    r = post({'orders.csv':'hour,cost\n0,1\n0,2\n1,3\n',
              'rates.csv':'hour,cost\n0,58\n2,42\n','period.csv':'hour,type\n0,night\n1,night\n'},'hour')
    assert r.status_code == 200
    assert r.headers['x-matches'] == '2,3'
    df = pd.read_csv(io.BytesIO(r.content))
    assert df.cost.tolist() == [1,2,3]
    assert df.cost_table2.dropna().tolist() == [58,58]
    assert df.type.tolist() == ['night'] * 3


@pytest.mark.parametrize('table,key,reason',[
    ('id,cost\n1,11\n', None, 'matching column'),
    ('id,cost\n1,11\n1,12\n','id','unique'),
    ('id,cost\n,11\n','id','non-empty'),
    ('id,cost\n2,11\n','id','No matching'),
    ('code,cost\n1,11\n','id','shared')])
def test_invalid(post, table, key, reason):
    r = post({'orders.csv':'id,item\n1,milk\n','rates.csv':table},key)
    assert r.status_code == 422 and reason in r.json()['detail']
