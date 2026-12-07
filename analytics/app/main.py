from datetime import datetime
from typing import Optional
from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="MediCore Synthetic Analytics", version="1.0.0",
              description="Aggregate operational metrics only. No diagnosis or treatment recommendations.")

class AppointmentRecord(BaseModel):
    status: str
    scheduled_minutes: int = Field(ge=0, le=1440)
    wait_minutes: Optional[int] = Field(default=None, ge=0, le=10080)

class LabRecord(BaseModel):
    ordered_at: datetime
    resulted_at: Optional[datetime] = None

class AnalyticsInput(BaseModel):
    appointments: list[AppointmentRecord] = []
    lab_orders: list[LabRecord] = []

@app.get("/health")
def health():
    return {"status": "ok", "service": "medicore-analytics"}

@app.post("/analytics/summary")
def summary(payload: AnalyticsInput):
    appts = payload.appointments
    scheduled = [a for a in appts if a.status != "cancelled"]
    total_minutes = sum(a.scheduled_minutes for a in scheduled)
    wait_values = [a.wait_minutes for a in appts if a.wait_minutes is not None]
    completed_labs = [x for x in payload.lab_orders if x.resulted_at is not None]
    turnaround = [(x.resulted_at - x.ordered_at).total_seconds()/3600 for x in completed_labs]
    return {
        "appointment_count": len(appts),
        "active_appointment_count": len(scheduled),
        "cancelled_count": sum(a.status == "cancelled" for a in appts),
        "scheduled_minutes": total_minutes,
        "average_wait_minutes": round(sum(wait_values)/len(wait_values), 2) if wait_values else None,
        "completed_lab_count": len(completed_labs),
        "average_lab_turnaround_hours": round(sum(turnaround)/len(turnaround), 2) if turnaround else None
    }
