from fastapi.testclient import TestClient
import main
import pytest
from app.tools.viz_tools import create_line_chart

@pytest.fixture
def case(tmp_path,monkeypatch):
    monkeypatch.setattr(main,'UPLOADS',tmp_path)
    p=tmp_path/'cost.csv'
    p.write_text('hour,rider_cost_per_order\n'+''.join(f'{i},{58 if i<4 else 42 if i<6 or i>=22 else 34}\n' for i in range(24)))
    def step(tool,params):
        return dict(tool_needed=tool,params=params,status='pending',action=tool,description=tool)
    plan={'goal':'test','plan_steps':[step('train_clustering',dict(feature_cols=['hour','rider_cost_per_order'],n_clusters=3)),step('line_chart',dict(x_col='hour',y_col='rider_cost_per_order')),step('validate_claims',{}),step('generate_report',{})]}
    return dict(dataset_path=str(p),user_question='compare hours',plan=plan,observations=[],charts=[],trace_logs=[],sources=[])

@pytest.mark.parametrize('approved',[True,False])
def test_restart(case,approved):
    client=TestClient(main.app)
    r=client.post('/api/approve',json={'session_id':'afterrestart','saved':case,'approved':approved})
    assert r.status_code==200
    d=r.json()
    assert d['completed'] and d['final_report']
    assert any(o['tool_name']=='train_clustering' and o['success'] for o in d['observations'])==approved
    assert d['charts'][0]['output_data']['chart_spec']['data'][0]['x']==list(range(24))

def test_retry(case,monkeypatch):
    client=TestClient(main.app,raise_server_exceptions=False)
    main.SESSIONS['retry']=case|{'session_id':'retry','requires_human_approval':True}
    body={'session_id':'retry','approved':False}
    def fail(state):
        assert client.post('/api/approve',json=body).status_code==409
        raise RuntimeError()
    with monkeypatch.context() as m:
        m.setattr(main,'run',fail)
        assert client.post('/api/approve',json=body).status_code==500
    assert main.SESSIONS['retry']['requires_human_approval']
    assert client.post('/api/approve',json=body).json()['completed']
