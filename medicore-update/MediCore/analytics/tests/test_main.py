from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_health():
    assert client.get('/health').json()['status'] == 'ok'

def test_summary_aggregates_synthetic_metrics():
    response = client.post('/analytics/summary', json={
        'appointments': [
            {'status':'completed','scheduled_minutes':30,'wait_minutes':10},
            {'status':'cancelled','scheduled_minutes':20,'wait_minutes':20}
        ],
        'lab_orders': []
    })
    assert response.status_code == 200
    body = response.json()
    assert body['appointment_count'] == 2
    assert body['active_appointment_count'] == 1
    assert body['average_wait_minutes'] == 15
