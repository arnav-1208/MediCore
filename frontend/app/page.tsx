
'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'https://medicore-api-607l.onrender.com/api';
type Role =
  | 'admin'
  | 'receptionist'
  | 'doctor'
  | 'nurse'
  | 'patient'
  | 'billing_officer'
  | 'lab_technician';

type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  patientId?: string;
};

 
type Patient = {
  id: string;
  patient_number: string;
  full_name: string;
  phone?: string;
  email?: string;
  date_of_birth?: string;
  sex?: string;
  address?: string;
};

type RecordData = {
  patient: Patient;
  admissions: any[];
  appointments: any[];
  vitals: any[];
  treatments: any[];
  encounters: any[];
  labOrders: any[];
  invoices: any[];
};

const portals: { role: Role; title: string; email: string }[] = [
  { role: 'admin', title: 'Admin', email: 'admin@medicore.local' },
  { role: 'receptionist', title: 'Reception', email: 'reception@medicore.local' },
  { role: 'doctor', title: 'Doctor', email: 'doctor@medicore.local' },
  { role: 'nurse', title: 'Nurse', email: 'nurse@medicore.local' },
  { role: 'patient', title: 'Patient', email: 'patient@medicore.local' },
  { role: 'billing_officer', title: 'Billing', email: '' },
  { role: 'lab_technician', title: 'Laboratory', email: '' },
];

const navByRole: Record<Role, string[]> = {
  admin: ['Overview', 'Patient Desk', 'Create Accounts', 'Appointments', 'Bed Management', 'Operations', 'Audit Logs'],
  receptionist: ['Overview', 'Patient Desk', 'Create Accounts', 'Appointments', 'Bed Management'],
  doctor: ['Overview', 'My Patients', 'Appointments', 'Clinical Care', 'Prescriptions', 'Operations'],
  nurse: ['Overview', 'Ward Patients', 'Medication Administration', 'Clinical Care'],
  patient: ['My Health', 'Book Appointment', 'My Appointments', 'My Reports', 'My Operations'],
  billing_officer: ['Overview', 'Billing'],
  lab_technician: ['Overview', 'Laboratory'],
};

export default function Home() {
  const [token, setToken] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [loginRole, setLoginRole] = useState<Role>('admin');
  const [email, setEmail] = useState('admin@medicore.local');
  const [password, setPassword] = useState('Suraj@1234');
  const [fullName, setFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupDob, setSignupDob] = useState('');

  const [view, setView] = useState('Overview');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [patients, setPatients] = useState<Patient[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<RecordData | null>(null);

  const [appointments, setAppointments] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [medications, setMedications] = useState<any[]>([]);
  const [surgeries, setSurgeries] = useState<any[]>([]);
  const [encounters, setEncounters] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [labOrders, setLabOrders] = useState<any[]>([]);

  const [setupLink, setSetupLink] = useState('');

  const [account, setAccount] = useState({
    fullName: '',
    email: '',
    role: 'patient' as Role,
    departmentId: '',
    specialization: '',
    phone: '',
    dateOfBirth: '',
    sex: '',
    address: '',
    emergencyContact: '',
  });

  const request = useCallback(async (
    path: string,
    method = 'GET',
    body?: any,
    auth = true
  ) => {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data?.error?.message || `Request failed (${response.status})`);
    }

    return data;
  }, [token]);

  // Restore an existing session after page reload.
  useEffect(() => {
    const savedToken = localStorage.getItem('medicore_token');
    const savedUser = localStorage.getItem('medicore_user');

    const params = new URLSearchParams(window.location.search);
    const activation = params.get('setupToken');

    if (activation) {
      setSetupToken(activation);
      setMode('activate');
    }

    if (savedToken && savedUser) {
      try {
        setUser(JSON.parse(savedUser));
        setToken(savedToken);
      } catch {
        localStorage.removeItem('medicore_token');
        localStorage.removeItem('medicore_user');
      }
    }
  }, []);

  async function login(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');

    try {
      const data = await request(
        '/auth/login',
        'POST',
        { email, password },
        false
      );

      if (data.user.role !== loginRole) {
        throw new Error(`This account belongs to ${data.user.role}. Select the correct portal.`);
      }

      const loggedUser: User = {
        ...data.user,
        name: data.user.name || data.user.full_name || data.user.email,
      };

      localStorage.setItem('medicore_token', data.token);
      localStorage.setItem('medicore_user', JSON.stringify(loggedUser));

      setToken(data.token);
      setUser(loggedUser);
      setView(loggedUser.role === 'patient' ? 'My Health' : 'Overview');
      setNotice('Login successful');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function signup(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');

    try {
      const data = await request('/auth/signup', 'POST', {
        fullName,
        email,
        password,
        phone: signupPhone,
        dateOfBirth: signupDob,
      }, false);

      setNotice(`Patient account created. Patient ID: ${data.user?.patientNumber || 'Generated'}. Please log in.`);
      setMode('login');
      setLoginRole('patient');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function activate(e: FormEvent) {
    e.preventDefault();

    try {
      const data = await request('/auth/activate', 'POST', {
        token: setupToken,
        newPassword,
      }, false);

      setNotice(data.message);
      setMode('login');
      window.history.replaceState({}, '', window.location.pathname);
    } catch (err: any) {
      setError(err.message);
    }
  }

  function logout() {
    localStorage.removeItem('medicore_token');
    localStorage.removeItem('medicore_user');
    setToken('');
    setUser(null);
    setSelected(null);
    setView('Overview');
  }

  const refresh = useCallback(async () => {
    if (!user || !token) return;

    setError('');

    try {
      const tasks: Promise<any>[] = [
        request('/appointments').catch(() => ({ data: [] })),
        request('/providers').catch(() => ({ data: [] })),
        request('/departments').catch(() => ({ data: [] })),
      ];

      const [a, p, d] = await Promise.all(tasks);

      setAppointments(a.data || []);
      setProviders(p.data || []);
      setDepartments(d.data || []);

      if (['admin', 'receptionist', 'doctor', 'nurse'].includes(user.role)) {
        const [r, patientList] = await Promise.all([
          request('/rooms').catch(() => ({ data: [] })),
          request('/patients').catch(() => ({ data: [] })),
        ]);
        setRooms(r.data || []);
        setPatients(patientList.data || []);
      }

      if (['admin', 'doctor', 'nurse', 'patient'].includes(user.role)) {
        const [pr, s] = await Promise.all([
          request('/prescriptions').catch(() => ({ data: [] })),
          request('/surgeries').catch(() => ({ data: [] })),
        ]);
        setPrescriptions(pr.data || []);
        setSurgeries(s.data || []);
      }

      if (['admin', 'nurse', 'doctor'].includes(user.role)) {
        const m = await request('/medication-administrations').catch(() => ({ data: [] }));
        setMedications(m.data || []);
      }

      if (['admin', 'doctor', 'nurse'].includes(user.role)) {
        const e = await request('/encounters').catch(() => ({ data: [] }));
        setEncounters(e.data || []);
      }

      if (user.role === 'admin') {
        const logs = await request('/audit').catch(() => ({ data: [] }));
        setAuditLogs(logs.data || []);
      }

      if (user.role === 'billing_officer') {
        const i = await request('/invoices').catch(() => ({ data: [] }));
        setInvoices(i.data || []);
      }

      if (user.role === 'lab_technician') {
        const l = await request('/lab-orders').catch(() => ({ data: [] }));
        setLabOrders(l.data || []);
      }

      if (user.role === 'patient' && user.patientId) {
        await loadPatient(user.patientId);
      }
    } catch (err: any) {
      setError(err.message);
    }
  }, [user, token, request]);

  useEffect(() => {
    if (token && user) refresh();
  }, [token, user, refresh]);

  async function loadPatient(id: string) {
    try {
      const data = await request(`/patients/${id}/overview`);
      setSelected(data.data);
      setError('');
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function searchPatients(e: FormEvent) {
    e.preventDefault();
    setSelected(null);

    try {
      const data = await request(`/patients/search?q=${encodeURIComponent(query)}`);
      setPatients(data.data || []);
      if (!data.data?.length) setNotice('No matching patient found.');
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function createAccount(e: FormEvent) {
    e.preventDefault();

    try {
      const data = await request('/admin/accounts', 'POST', {
  ...account,
  departmentId: account.departmentId || undefined,
   });

      setNotice(
        `${data.data.role} account created for ${data.data.email}. ` +
        (data.data.emailSent ? 'Setup email sent.' : 'Copy the setup link below.')
      );

      setSetupLink(data.data.setupLink || '');

      setAccount({
        fullName: '',
        email: '',
        role: 'patient',
        departmentId: '',
        specialization: '',
        phone: '',
        dateOfBirth: '',
        sex: '',
        address: '',
        emergencyContact: '',
      });

      await refresh();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function discharge(id: string) {
    const notes = window.prompt('Discharge summary / notes') || '';

    try {
      await request(`/admissions/${id}/discharge`, 'PATCH', { notes });
      setNotice('Patient discharged and bed released.');

      if (selected) await loadPatient(selected.patient.id);
      await refresh();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const availableBeds = useMemo(
    () => rooms.filter(r => r.status === 'available'),
    [rooms]
  );

  if (!user) {
    return (
      <div className="auth-wrap">
        <div className="login card">
          <div className="brand" style={{ color: '#1769d2' }}>✚ MediCore</div>
          <h1>Hospital Management System</h1>
          <p className="muted">Secure role-based hospital portal</p>

          {mode === 'login' && (
            <>
              <div className="portal-grid">
                {portals.map(portal => (
                  <button
                    type="button"
                    key={portal.role}
                    className={`portal ${loginRole === portal.role ? 'active' : ''}`}
                    onClick={() => {
                      setLoginRole(portal.role);
                      setEmail(portal.email);
                      setError('');
                    }}
                  >
                    <b>{portal.title}</b>
                    <small>{portal.role.replace('_', ' ')}</small>
                  </button>
                ))}
              </div>

              <form onSubmit={login}>
                <Field label="Email / Login ID">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </Field>

                <Field label="Password">
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                </Field>

                <button className="btn full" disabled={busy}>
                  {busy ? 'Please wait...' : `Login as ${loginRole}`}
                </button>
              </form>

              <div className="auth-actions">
                <button className="link-btn" onClick={() => setMode('signup')}>
                  Patient Sign Up
                </button>
                <button
                  className="link-btn"
                  onClick={() => setNotice('Use the password reset option when email delivery is configured.')}
                >
                  Forgot Password?
                </button>
              </div>
            </>
          )}

          {mode === 'signup' && (
            <>
              <h2>Patient Registration</h2>
              <form onSubmit={signup}>
                <Field label="Full name">
                  <input required value={fullName} onChange={e => setFullName(e.target.value)} />
                </Field>
                <Field label="Email">
                  <input type="email" required value={email} onChange={e => setEmail(e.target.value)} />
                </Field>
                <Field label="Password (minimum 10 characters)">
                  <input type="password" minLength={10} required value={password} onChange={e => setPassword(e.target.value)} />
                </Field>
                <Field label="Phone">
                  <input value={signupPhone} onChange={e => setSignupPhone(e.target.value)} />
                </Field>
                <Field label="Date of birth">
                  <input type="date" value={signupDob} onChange={e => setSignupDob(e.target.value)} />
                </Field>
                <button className="btn full" disabled={busy}>Create Patient Account</button>
              </form>
              <button className="link-btn" onClick={() => setMode('login')}>Back to Login</button>
            </>
          )}

          {mode === 'activate' && (
            <>
              <h2>Set Your Password</h2>
              <form onSubmit={activate}>
                <Field label="New password">
                  <input type="password" minLength={10} required value={newPassword} onChange={e => setNewPassword(e.target.value)} />
                </Field>
                <button className="btn full">Activate Account</button>
              </form>
            </>
          )}

          {error && <p className="error">{error}</p>}
          {notice && <p className="success-text">{notice}</p>}
          <p className="muted tiny">Educational demo · Synthetic patient data only</p>
        </div>
      </div>
    );
  }

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">✚ MediCore</div>
        <div className="nav">
          {navByRole[user.role].map(item => (
            <button
              key={item}
              className={view === item ? 'nav-active' : ''}
              onClick={() => {
                setView(item);
                setError('');
                setNotice('');
              }}
            >
              {item}
            </button>
          ))}
        </div>
        <p className="side-note">Educational demo<br />Synthetic patient records</p>
      </aside>

      <main className="main">
        <header className="top">
          <div>
            <h1>{view}</h1>
            <span className="muted">{user.role.replace('_', ' ')} workspace</span>
          </div>
          <div className="toolbar">
            <span className="pill">{user.role.toUpperCase()}</span>
            <b>{user.name}</b>
            <button className="btn secondary" onClick={logout}>Sign out</button>
          </div>
        </header>

        {error && <div className="alert error">{error}</div>}
        {notice && <div className="alert success">{notice}</div>}

        {/* ADMIN DASHBOARD */}
        {user.role === 'admin' && view === 'Overview' && (
          <section className="section">
            <h2>Hospital Overview</h2>
            <Stats appointments={appointments.length} patients={patients.length} beds={rooms.length} available={availableBeds.length} />
            <div className="card section">
              <h3>Hospital Management</h3>
              <p>Manage staff accounts, patients, appointments, beds, operations and audit history from the navigation menu.</p>
            </div>
          </section>
        )}

        {/* RECEPTION DASHBOARD */}
        {user.role === 'receptionist' && view === 'Overview' && (
          <section className="section">
            <h2>Reception Overview</h2>
            <Stats appointments={appointments.length} patients={patients.length} beds={rooms.length} available={availableBeds.length} />
            <p className="muted">Use Patient Desk to find records, register patients and manage admissions.</p>
          </section>
        )}

        {/* DOCTOR DASHBOARD */}
        {user.role === 'doctor' && view === 'Overview' && (
          <section className="section">
            <h2>Doctor Workspace</h2>
            <Stats appointments={appointments.length} patients={patients.length} beds={rooms.length} available={availableBeds.length} />
            <div className="card section">
              <h3>Clinical Work</h3>
              <p>Review appointments, open patient records, create encounters, prescribe medicines and manage operations.</p>
            </div>
          </section>
        )}

        {/* NURSE DASHBOARD */}
        {user.role === 'nurse' && view === 'Overview' && (
          <section className="section">
            <h2>Nursing Station</h2>
            <Stats appointments={appointments.length} patients={patients.length} beds={rooms.length} available={availableBeds.length} />
            <div className="card section">
              <h3>Patient Care</h3>
              <p>Review assigned medication schedules, record administration status and document nursing observations.</p>
            </div>
          </section>
        )}

        {/* PATIENT PORTAL */}
        {user.role === 'patient' && (
          <>
            {view === 'My Health' && selected && (
              <PatientProfile data={selected} onDischarge={discharge} />
            )}

            {view === 'Book Appointment' && user.patientId && (
              <AppointmentBooking
                patientId={user.patientId}
                providers={providers}
                departments={departments}
                request={request}
                onDone={refresh}
              />
            )}

            {view === 'My Appointments' && (
              <section className="card section">
                <h2>My Appointments</h2>
                <DataTable
                  headers={['Doctor', 'Patient ID', 'Date', 'Status', 'Reason']}
                  rows={appointments.map(a => [
                    a.provider_name,
                    a.patient_number,
                    new Date(a.starts_at).toLocaleString(),
                    a.status,
                    a.reason,
                  ])}
                />
              </section>
            )}

            {view === 'My Reports' && selected && (
              <section className="card section">
                <h2>My Medical Reports</h2>
                <h3>Laboratory</h3>
                <DataTable headers={['Test', 'Status', 'Result', 'Date']} rows={selected.labOrders.map(x => [x.test_name, x.status, x.result_value, x.created_at])} />
                <h3>Prescriptions</h3>
                <DataTable headers={['Medicine', 'Dosage', 'Frequency', 'Route']} rows={prescriptions.map(x => [x.medication_name, x.dosage, x.frequency, x.route])} />
              </section>
            )}

            {view === 'My Operations' && (
              <section className="card section">
                <h2>My Operation Status</h2>
                <DataTable headers={['Procedure', 'Surgeon', 'Scheduled', 'Status', 'Notes']} rows={surgeries.map(x => [x.procedure_name, x.surgeon_name, x.scheduled_at ? new Date(x.scheduled_at).toLocaleString() : 'Not scheduled', x.status, x.operation_notes])} />
              </section>
            )}
          </>
        )}

        {/* PATIENT SEARCH / DESK */}
        {['Patient Desk', 'My Patients', 'Ward Patients'].includes(view) && user.role !== 'patient' && (
          <section className="card section">
            <h2>Patient Search</h2>
            <form className="search-row" onSubmit={searchPatients}>
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search patient name, phone or patient ID"
                minLength={2}
                required
              />
              <button className="btn">Search</button>
            </form>

            {patients.length > 0 && (
              <DataTable
                headers={['Patient', 'Patient ID', 'Phone', 'Action']}
                rows={patients.map(p => [
                  p.full_name,
                  p.patient_number,
                  p.phone,
                  <button className="btn small" key={p.id} onClick={() => loadPatient(p.id)}>Open Record</button>,
                ])}
              />
            )}

            {selected && (
              <PatientProfile data={selected} onDischarge={discharge} />
            )}
          </section>
        )}

        {/* CREATE STAFF AND PATIENT ACCOUNTS */}
        {view === 'Create Accounts' && ['admin', 'receptionist'].includes(user.role) && (
          <section className="card section">
            <h2>Create Hospital Account</h2>
            <p className="muted">Reception can create patient accounts. Admin can provision staff accounts.</p>
            <form className="form-grid" onSubmit={createAccount}>
              <Field label="Full name">
                <input required value={account.fullName} onChange={e => setAccount({ ...account, fullName: e.target.value })} />
              </Field>
              <Field label="Email">
                <input type="email" required value={account.email} onChange={e => setAccount({ ...account, email: e.target.value })} />
              </Field>
              <Field label="Role">
                <select value={account.role} onChange={e => setAccount({ ...account, role: e.target.value as Role })}>
                  {(user.role === 'admin'
                    ? portals.map(x => x.role)
                    : ['patient' as Role]
                  ).map(x => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>

              {account.role === 'doctor' && (
                <>
                  <Field label="Department">
                    <select required value={account.departmentId} onChange={e => setAccount({ ...account, departmentId: e.target.value })}>
                      <option value="">Select department</option>
                      {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Specialization">
                    <input value={account.specialization} onChange={e => setAccount({ ...account, specialization: e.target.value })} />
                  </Field>
                </>
              )}

              {account.role === 'patient' && (
                <>
                  <Field label="Phone">
                    <input value={account.phone} onChange={e => setAccount({ ...account, phone: e.target.value })} />
                  </Field>
                  <Field label="Date of birth">
                    <input type="date" value={account.dateOfBirth} onChange={e => setAccount({ ...account, dateOfBirth: e.target.value })} />
                  </Field>
                  <Field label="Sex">
                    <select value={account.sex} onChange={e => setAccount({ ...account, sex: e.target.value })}>
                      <option value="">Not specified</option>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                      <option value="other">Other</option>
                    </select>
                  </Field>
                  <Field label="Address">
                    <input value={account.address} onChange={e => setAccount({ ...account, address: e.target.value })} />
                  </Field>
                  <Field label="Emergency contact">
                    <input value={account.emergencyContact} onChange={e => setAccount({ ...account, emergencyContact: e.target.value })} />
                  </Field>
                </>
              )}
              <button className="btn">Create Account</button>
            </form>
            {setupLink && <SetupLink link={setupLink} />}
          </section>
        )}

        {/* APPOINTMENTS */}
        {view === 'Appointments' && (
          <section className="card section">
            <h2>Appointment Schedule</h2>
            <DataTable
              headers={['Patient ID', 'Doctor', 'Date', 'Status', 'Reason']}
              rows={appointments.map(a => [
                a.patient_number,
                a.provider_name,
                new Date(a.starts_at).toLocaleString(),
                a.status,
                a.reason,
              ])}
            />
          </section>
        )}

        {/* BED MANAGEMENT */}
        {view === 'Bed Management' && (
          <section className="card section">
            <h2>Ward / Room / Bed Management</h2>
            <DataTable
              headers={['Ward', 'Room', 'Type', 'Floor', 'Bed', 'Status']}
              rows={rooms.map(r => [r.ward, r.room_number, r.room_type, r.floor, r.bed_number, r.status])}
            />
            {selected && ['admin', 'receptionist'].includes(user.role) && (
              <AdmissionBooking data={selected} rooms={rooms} providers={providers} request={request} onDone={refresh} />
            )}
          </section>
        )}

        {/* DOCTOR CLINICAL CARE */}
        {view === 'Clinical Care' && ['doctor', 'nurse'].includes(user.role) && (
          <ClinicalWorkspace
            user={user}
            patients={patients}
            encounters={encounters}
            request={request}
            onDone={refresh}
          />
        )}

        {/* PRESCRIPTION MANAGEMENT */}
        {view === 'Prescriptions' && user.role === 'doctor' && (
          <PrescriptionWorkspace
            patients={patients}
            encounters={encounters}
            prescriptions={prescriptions}
            request={request}
            onDone={refresh}
          />
        )}

        {/* NURSE MEDICATION ADMINISTRATION */}
        {view === 'Medication Administration' && user.role === 'nurse' && (
          <MedicationWorkspace medications={medications} request={request} onDone={refresh} />
        )}

        {/* OPERATIONS */}
        {view === 'Operations' && ['admin', 'doctor'].includes(user.role) && (
          <SurgeryWorkspace
            patients={patients}
            providers={providers}
            departments={departments}
            surgeries={surgeries}
            request={request}
            onDone={refresh}
            role={user.role}
          />
        )}

        {/* ADMIN AUDIT */}
        {view === 'Audit Logs' && user.role === 'admin' && (
          <section className="card section">
            <h2>System Audit Logs</h2>
            <DataTable headers={['Action', 'Resource', 'Resource ID', 'Date']} rows={auditLogs.map(x => [x.action, x.resource_type, x.resource_id, new Date(x.created_at).toLocaleString()])} />
          </section>
        )}

        {view === 'Billing' && user.role === 'billing_officer' && (
          <section className="card section">
            <h2>Billing Management</h2>
            <DataTable headers={['Invoice', 'Patient', 'Amount', 'Status']} rows={invoices.map(x => [x.id, x.patient_id, (x.amount_cents / 100).toFixed(2), x.status])} />
          </section>
        )}

        {view === 'Laboratory' && user.role === 'lab_technician' && (
          <LabWorkspace orders={labOrders} request={request} onDone={refresh} />
        )}

        <footer className="footer">
          MediCore · Role-based access · Synthetic demo data · Audit logging
        </footer>
      </main>
    </div>
  );
}

/* SHARED UI */

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="field">{label}{children}</label>;
}

function Stats({ appointments, patients, beds, available }: {
  appointments: number;
  patients: number;
  beds: number;
  available: number;
}) {
  return (
    <div className="cards">
      <Metric label="Appointments" value={appointments} />
      <Metric label="Patients" value={patients} />
      <Metric label="Total beds" value={beds} />
      <Metric label="Available beds" value={available} />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="card"><span className="muted">{label}</span><div className="metric">{value}</div></div>;
}

function DataTable({ headers, rows }: { headers: string[]; rows: any[][] }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((row, i) => (
            <tr key={i}>{row.map((cell, j) => <td key={j}>{cell ?? '—'}</td>)}</tr>
          )) : (
            <tr><td colSpan={headers.length} className="muted">No records found</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string }) {
  return <div><small>{label}</small><b>{value || '—'}</b></div>;
}

function PatientProfile({ data, onDischarge }: {
  data: RecordData;
  onDischarge: (id: string) => void;
}) {
  const p = data.patient;

  return (
    <section className="section card patient-profile">
      <div className="profile-head">
        <div>
          <span className="eyebrow">PATIENT PROFILE</span>
          <h2>{p.full_name}</h2>
          <p className="muted">{p.patient_number} · {p.phone || 'No phone'}</p>
        </div>
        <span className="pill">
          {data.admissions.some(a => a.status === 'admitted') ? 'Currently admitted' : 'Not admitted'}
        </span>
      </div>

      <div className="info-grid">
        <Info label="Date of birth" value={p.date_of_birth?.slice(0, 10)} />
        <Info label="Sex" value={p.sex} />
        <Info label="Address" value={p.address} />
        <Info label="Email" value={p.email} />
      </div>

      <h3>Admissions / Ward / Room / ICU</h3>
      <DataTable
        headers={['Ward', 'Room', 'Bed', 'Type', 'Admitted', 'Status', 'Action']}
        rows={data.admissions.map(a => [
          a.ward,
          a.room_number,
          a.bed_number,
          a.admission_type,
          a.admitted_at ? new Date(a.admitted_at).toLocaleString() : '',
          a.status,
          a.status === 'admitted'
            ? <button className="btn small" key={a.id} onClick={() => onDischarge(a.id)}>Discharge</button>
            : '—',
        ])}
      />

      <h3>Appointments</h3>
      <DataTable
        headers={['Doctor', 'Department', 'Date', 'Status']}
        rows={data.appointments.map(a => [
          a.doctor_name,
          a.department,
          new Date(a.starts_at).toLocaleString(),
          a.status,
        ])}
      />

      <h3>Vitals</h3>
      <DataTable
        headers={['Date', 'Temperature', 'BP', 'Pulse', 'SpO₂']}
        rows={data.vitals.map(v => [
          new Date(v.recorded_at).toLocaleString(),
          v.temperature_c,
          `${v.systolic_bp || '—'}/${v.diastolic_bp || '—'}`,
          v.pulse_bpm,
          v.spo2_percent,
        ])}
      />

      <h3>Treatment History</h3>
      <DataTable
        headers={['Date', 'Author', 'Type', 'Diagnosis', 'Treatment', 'Follow-up']}
        rows={data.treatments.map(t => [
          new Date(t.created_at).toLocaleString(),
          t.author_name,
          t.note_type,
          t.diagnosis,
          t.treatment,
          t.follow_up,
        ])}
      />

      <h3>Laboratory Reports</h3>
      <DataTable
        headers={['Test', 'Status', 'Result', 'Unit', 'Date']}
        rows={data.labOrders.map(l => [
          l.test_name,
          l.status,
          l.result_value,
          l.unit,
          new Date(l.created_at).toLocaleDateString(),
        ])}
      />

      <h3>Invoices</h3>
      <DataTable
        headers={['Invoice', 'Amount', 'Currency', 'Status']}
        rows={data.invoices.map(i => [
          i.id.slice(0, 8),
          (i.amount_cents / 100).toFixed(2),
          i.currency,
          i.status,
        ])}
      />
    </section>
  );
}

/* APPOINTMENT BOOKING */

function AppointmentBooking({ patientId, providers, departments, request, onDone }: any) {
  const [departmentId, setDepartmentId] = useState('');
  const [providerId, setProviderId] = useState('');
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<string[]>([]);
  const [slot, setSlot] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');

  const filtered = providers.filter((p: any) => !departmentId || p.department_id === departmentId);

  async function loadSlots() {
    setSlot('');
    if (!providerId || !date) return;

    try {
      const data = await request(`/availability?providerId=${providerId}&date=${date}`);
      setSlots(data.data || []);
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();

    try {
      const start = new Date(`${date}T${slot}:00`);

      await request('/appointments', 'POST', {
        patientId,
        providerId,
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 30 * 60000).toISOString(),
        reason,
      });

      setMessage('Appointment booked successfully.');
      setSlot('');
      await loadSlots();
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  return (
    <section className="card section">
      <h2>Book Doctor Appointment</h2>
      <form className="form-grid" onSubmit={submit}>
        <Field label="Department">
          <select required value={departmentId} onChange={e => {
            setDepartmentId(e.target.value);
            setProviderId('');
            setSlots([]);
          }}>
            <option value="">Select department</option>
            {departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>

        <Field label="Doctor">
          <select required value={providerId} onChange={e => {
            setProviderId(e.target.value);
            setSlots([]);
            setSlot('');
          }}>
            <option value="">Select doctor</option>
            {filtered.map((p: any) => <option key={p.id} value={p.id}>{p.full_name} · {p.specialization}</option>)}
          </select>
        </Field>

        <Field label="Date">
          <input type="date" min={new Date().toISOString().slice(0, 10)} required value={date} onChange={e => setDate(e.target.value)} />
        </Field>

        <button type="button" className="btn secondary" disabled={!date || !providerId} onClick={loadSlots}>
          Find Available Slots
        </button>

        <Field label="Available slot">
          <select required value={slot} onChange={e => setSlot(e.target.value)}>
            <option value="">Select time</option>
            {slots.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>

        <Field label="Reason for visit">
          <input value={reason} onChange={e => setReason(e.target.value)} />
        </Field>

        <button className="btn" disabled={!slot}>Confirm Appointment</button>
      </form>
      {message && <p className="muted">{message}</p>}
    </section>
  );
}

/* ADMISSION */

function AdmissionBooking({ data, rooms, providers, request, onDone }: any) {
  const [bedId, setBedId] = useState('');
  const [type, setType] = useState('inpatient');
  const [diagnosis, setDiagnosis] = useState('');
  const [provider, setProvider] = useState('');
  const [message, setMessage] = useState('');

  const available = rooms.filter((r: any) => r.status === 'available');

  async function submit(e: FormEvent) {
    e.preventDefault();

    try {
      await request('/admissions', 'POST', {
        patientId: data.patient.id,
        bedId,
        admissionType: type,
        diagnosis,
        attendingProviderId: provider || undefined,
      });

      setMessage('Admission created and bed allocated.');
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  return (
    <section className="section subcard">
      <h3>Admit Selected Patient</h3>
      <form className="form-grid" onSubmit={submit}>
        <Field label="Available bed">
          <select required value={bedId} onChange={e => setBedId(e.target.value)}>
            <option value="">Select bed</option>
            {available.map((r: any) => (
              <option key={r.bed_id} value={r.bed_id}>
                {r.ward} · Room {r.room_number} · Bed {r.bed_number}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Admission type">
          <select value={type} onChange={e => setType(e.target.value)}>
            <option value="inpatient">Inpatient</option>
            <option value="icu">ICU</option>
            <option value="emergency">Emergency</option>
            <option value="observation">Observation</option>
          </select>
        </Field>
        <Field label="Attending doctor">
          <select value={provider} onChange={e => setProvider(e.target.value)}>
            <option value="">Not assigned</option>
            {providers.map((p: any) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </Field>
        <Field label="Admission reason">
          <input value={diagnosis} onChange={e => setDiagnosis(e.target.value)} />
        </Field>
        <button className="btn">Confirm Admission</button>
      </form>
      {message && <p className="muted">{message}</p>}
    </section>
  );
}

/* DOCTOR / NURSE CLINICAL WORKSPACE */

function ClinicalWorkspace({ user, patients, encounters, request, onDone }: any) {
  const [patientId, setPatientId] = useState('');
  const [providerId, setProviderId] = useState('');
  const [notes, setNotes] = useState('');
  const [temperature, setTemperature] = useState('');
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [pulse, setPulse] = useState('');
  const [spo2, setSpo2] = useState('');
  const [treatment, setTreatment] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [message, setMessage] = useState('');

  async function createEncounter(e: FormEvent) {
    e.preventDefault();

    try {
      if (user.role !== 'doctor') throw new Error('Only doctors can create encounters.');

      const result = await request('/encounters', 'POST', {
        patientId,
        providerId,
        notes,
      });

      setMessage(`Encounter created: ${result.data.id}`);
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  async function saveVitals(e: FormEvent) {
    e.preventDefault();

    try {
      const body: any = { patientId };

      if (temperature) body.temperatureC = Number(temperature);
      if (systolic) body.systolicBp = Number(systolic);
      if (diastolic) body.diastolicBp = Number(diastolic);
      if (pulse) body.pulseBpm = Number(pulse);
      if (spo2) body.spo2Percent = Number(spo2);

      await request('/vitals', 'POST', body);
      setMessage('Vitals recorded.');
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  async function saveNote(e: FormEvent) {
    e.preventDefault();

    try {
      await request('/treatment-notes', 'POST', {
        patientId,
        noteType: user.role === 'nurse' ? 'nursing_note' : 'doctor_note',
        diagnosis: user.role === 'doctor' ? diagnosis : undefined,
        treatment,
      });

      setMessage('Clinical note saved.');
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  return (
    <section className="card section">
      <h2>Clinical Workspace</h2>

      <Field label="Select patient">
        <select required value={patientId} onChange={e => setPatientId(e.target.value)}>
          <option value="">Select patient</option>
          {patients.map((p: any) => <option key={p.id} value={p.id}>{p.full_name} · {p.patient_number}</option>)}
        </select>
      </Field>

      {user.role === 'doctor' && (
        <form className="form-grid section" onSubmit={createEncounter}>
          <h3>Create Clinical Encounter</h3>
          <Field label="Your provider ID">
            <input required value={providerId} onChange={e => setProviderId(e.target.value)} placeholder="Provider UUID" />
          </Field>
          <Field label="Encounter notes">
            <input value={notes} onChange={e => setNotes(e.target.value)} />
          </Field>
          <button className="btn" disabled={!patientId}>Create Encounter</button>
        </form>
      )}

      <div className="section">
        <h3>Record Vitals</h3>
        <form className="form-grid" onSubmit={saveVitals}>
          <Field label="Temperature °C"><input type="number" step="0.1" value={temperature} onChange={e => setTemperature(e.target.value)} /></Field>
          <Field label="Systolic BP"><input type="number" value={systolic} onChange={e => setSystolic(e.target.value)} /></Field>
          <Field label="Diastolic BP"><input type="number" value={diastolic} onChange={e => setDiastolic(e.target.value)} /></Field>
          <Field label="Pulse bpm"><input type="number" value={pulse} onChange={e => setPulse(e.target.value)} /></Field>
          <Field label="SpO₂ %"><input type="number" step="0.1" value={spo2} onChange={e => setSpo2(e.target.value)} /></Field>
          <button className="btn" disabled={!patientId}>Save Vitals</button>
        </form>
      </div>

      <div className="section">
        <h3>{user.role === 'nurse' ? 'Nursing Note' : 'Doctor Clinical Note'}</h3>
        <form className="form-grid" onSubmit={saveNote}>
          {user.role === 'doctor' && (
            <Field label="Diagnosis">
              <input value={diagnosis} onChange={e => setDiagnosis(e.target.value)} />
            </Field>
          )}
          <Field label="Treatment / observations">
            <input required value={treatment} onChange={e => setTreatment(e.target.value)} />
          </Field>
          <button className="btn" disabled={!patientId}>Save Clinical Note</button>
        </form>
      </div>

      <h3>Recent Encounters</h3>
      <DataTable headers={['Patient ID', 'Encounter', 'Created', 'Notes']} rows={encounters.map((e: any) => [e.patient_id, e.id, e.created_at, e.notes])} />
      {message && <p className="muted">{message}</p>}
    </section>
  );
}

/* DOCTOR PRESCRIPTIONS */

function PrescriptionWorkspace({ patients, encounters, prescriptions, request, onDone }: any) {
  const [encounterId, setEncounterId] = useState('');
  const [medicationName, setMedicationName] = useState('');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('');
  const [route, setRoute] = useState('oral');
  const [durationDays, setDurationDays] = useState('1');
  const [quantity, setQuantity] = useState('');
  const [instructions, setInstructions] = useState('');
  const [message, setMessage] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();

    try {
      await request('/prescriptions', 'POST', {
        encounterId,
        medicationName,
        dosage,
        frequency,
        route,
        durationDays: Number(durationDays),
        quantity,
        instructions,
      });

      setMessage('Prescription saved.');
      setMedicationName('');
      setDosage('');
      setInstructions('');
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  return (
    <section className="card section">
      <h2>Prescription Management</h2>
      <p className="muted">Prescriptions must be linked to a clinical encounter. This demo records clinician-entered information; it does not recommend medicines or doses.</p>

      <form className="form-grid" onSubmit={submit}>
        <Field label="Clinical encounter">
          <select required value={encounterId} onChange={e => setEncounterId(e.target.value)}>
            <option value="">Select encounter</option>
            {encounters.map((e: any) => (
              <option key={e.id} value={e.id}>{e.id} · {e.patient_id}</option>
            ))}
          </select>
        </Field>
        <Field label="Medicine name">
          <input required value={medicationName} onChange={e => setMedicationName(e.target.value)} />
        </Field>
        <Field label="Prescribed dosage">
          <input required value={dosage} onChange={e => setDosage(e.target.value)} />
        </Field>
        <Field label="Frequency">
          <input value={frequency} onChange={e => setFrequency(e.target.value)} placeholder="As prescribed" />
        </Field>
        <Field label="Route">
          <select value={route} onChange={e => setRoute(e.target.value)}>
            <option value="oral">Oral</option>
            <option value="topical">Topical</option>
            <option value="injection">Injection</option>
            <option value="inhalation">Inhalation</option>
            <option value="other">Other</option>
          </select>
        </Field>
        <Field label="Duration in days">
          <input type="number" min="1" max="365" value={durationDays} onChange={e => setDurationDays(e.target.value)} />
        </Field>
        <Field label="Quantity">
          <input value={quantity} onChange={e => setQuantity(e.target.value)} />
        </Field>
        <Field label="Instructions">
          <input value={instructions} onChange={e => setInstructions(e.target.value)} />
        </Field>
        <button className="btn">Save Prescription</button>
      </form>

      {message && <p className="muted">{message}</p>}

      <h3>Prescription Records</h3>
      <DataTable
        headers={['Patient', 'Medicine', 'Dosage', 'Frequency', 'Route', 'Date']}
        rows={prescriptions.map((p: any) => [
          p.patient_name || p.patient_id,
          p.medication_name,
          p.dosage,
          p.frequency,
          p.route,
          p.created_at ? new Date(p.created_at).toLocaleDateString() : '',
        ])}
      />
    </section>
  );
}

/* NURSE MEDICATION ADMINISTRATION */

function MedicationWorkspace({ medications, request, onDone }: any) {
  const [message, setMessage] = useState('');

  async function updateStatus(id: string, status: string) {
    const notes = window.prompt('Optional nursing note') || '';

    try {
      await request(`/medication-administrations/${id}/status`, 'PATCH', {
        status,
        notes,
      });

      setMessage(`Medication status recorded: ${status}`);
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  return (
    <section className="card section">
      <h2>Medication Administration Record</h2>
      <p className="muted">Record the status of an existing doctor-prescribed dose. Nurses cannot change the prescription or dose.</p>

      <DataTable
        headers={['Patient', 'Medicine', 'Prescribed dose', 'Frequency', 'Route', 'Scheduled', 'Status', 'Action']}
        rows={medications.map((m: any) => [
          m.patient_name || m.patient_number,
          m.medication_name,
          m.dosage,
          m.frequency,
          m.route,
          new Date(m.scheduled_for).toLocaleString(),
          m.status,
          m.status === 'pending'
            ? <div className="action-group" key={m.id}>
                <button className="btn small" onClick={() => updateStatus(m.id, 'given')}>Given</button>
                <button className="btn small secondary" onClick={() => updateStatus(m.id, 'missed')}>Missed</button>
                <button className="btn small secondary" onClick={() => updateStatus(m.id, 'refused')}>Refused</button>
                <button className="btn small secondary" onClick={() => updateStatus(m.id, 'held')}>Held</button>
              </div>
            : 'Recorded',
        ])}
      />
      {message && <p className="muted">{message}</p>}
    </section>
  );
}

/* SURGERY / OPERATION MANAGEMENT */

function SurgeryWorkspace({ patients, providers, departments, surgeries, request, onDone, role }: any) {
  const [patientId, setPatientId] = useState('');
  const [procedureName, setProcedureName] = useState('');
  const [surgeonProviderId, setSurgeonProviderId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [anesthesiaType, setAnesthesiaType] = useState('');
  const [operationNotes, setOperationNotes] = useState('');
  const [message, setMessage] = useState('');

  async function create(e: FormEvent) {
    e.preventDefault();

    try {
      await request('/surgeries', 'POST', {
        patientId,
        procedureName,
        surgeonProviderId: role === 'admin' ? surgeonProviderId : undefined,
        departmentId: departmentId || undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        anesthesiaType,
        operationNotes,
      });

      setMessage('Operation record created.');
      setProcedureName('');
      setScheduledAt('');
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  async function update(surgery: any, status: string) {
    const notes = window.prompt('Operation update / notes') || '';

    try {
      await request(`/surgeries/${surgery.id}/status`, 'PATCH', {
        status,
        operationNotes: notes || undefined,
        outcome: status === 'completed' ? notes || undefined : undefined,
        cancellationReason: status === 'cancelled' ? notes : undefined,
      });

      setMessage(`Operation status updated: ${status}`);
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  return (
    <section className="card section">
      <h2>Operation Theatre / Surgery Management</h2>

      <form className="form-grid" onSubmit={create}>
        <Field label="Patient">
          <select required value={patientId} onChange={e => setPatientId(e.target.value)}>
            <option value="">Select patient</option>
            {patients.map((p: any) => <option key={p.id} value={p.id}>{p.full_name} · {p.patient_number}</option>)}
          </select>
        </Field>

        <Field label="Procedure name">
          <input required value={procedureName} onChange={e => setProcedureName(e.target.value)} />
        </Field>

        {role === 'admin' && (
          <Field label="Surgeon">
            <select required value={surgeonProviderId} onChange={e => setSurgeonProviderId(e.target.value)}>
              <option value="">Select surgeon</option>
              {providers.map((p: any) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          </Field>
        )}

        <Field label="Department">
          <select value={departmentId} onChange={e => setDepartmentId(e.target.value)}>
            <option value="">Select department</option>
            {departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>

        <Field label="Scheduled date and time">
          <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} />
        </Field>

        <Field label="Anesthesia type">
          <input value={anesthesiaType} onChange={e => setAnesthesiaType(e.target.value)} />
        </Field>

        <Field label="Operation notes">
          <input value={operationNotes} onChange={e => setOperationNotes(e.target.value)} />
        </Field>

        <button className="btn">Create Operation Record</button>
      </form>

      {message && <p className="muted">{message}</p>}

      <h3>Operation Schedule and Status</h3>
      <DataTable
        headers={['Patient', 'Procedure', 'Surgeon', 'Scheduled', 'Status', 'Update']}
        rows={surgeries.map((s: any) => [
          s.patient_name || s.patient_number,
          s.procedure_name,
          s.surgeon_name,
          s.scheduled_at ? new Date(s.scheduled_at).toLocaleString() : 'Not scheduled',
          s.status,
          <div className="action-group" key={s.id}>
            {s.status !== 'in_progress' && s.status !== 'completed' && s.status !== 'cancelled' && (
              <button className="btn small" onClick={() => update(s, 'in_progress')}>Start</button>
            )}
            {s.status !== 'completed' && s.status !== 'cancelled' && (
              <button className="btn small" onClick={() => update(s, 'completed')}>Complete</button>
            )}
            {s.status !== 'cancelled' && s.status !== 'completed' && (
              <button className="btn small secondary" onClick={() => update(s, 'cancelled')}>Cancel</button>
            )}
          </div>,
        ])}
      />
    </section>
  );
}

/* LABORATORY */

function LabWorkspace({ orders, request, onDone }: any) {
  const [selected, setSelected] = useState<any>({});
  const [message, setMessage] = useState('');

  async function submit(e: FormEvent, id: string) {
    e.preventDefault();

    try {
      await request(`/lab-orders/${id}/result`, 'PATCH', selected[id]);
      setMessage('Lab result saved.');
      onDone();
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  return (
    <section className="card section">
      <h2>Laboratory Orders</h2>
      {orders.map((o: any) => (
        <form className="subcard section" key={o.id} onSubmit={e => submit(e, o.id)}>
          <h3>{o.test_name}</h3>
          <p className="muted">Patient: {o.patient_id} · Status: {o.status}</p>
          <Field label="Result">
            <input required value={selected[o.id]?.resultValue || ''} onChange={e => setSelected({ ...selected, [o.id]: { ...selected[o.id], resultValue: e.target.value } })} />
          </Field>
          <Field label="Unit">
            <input value={selected[o.id]?.unit || ''} onChange={e => setSelected({ ...selected, [o.id]: { ...selected[o.id], unit: e.target.value } })} />
          </Field>
          <Field label="Reference range">
            <input value={selected[o.id]?.referenceRange || ''} onChange={e => setSelected({ ...selected, [o.id]: { ...selected[o.id], referenceRange: e.target.value } })} />
          </Field>
          <button className="btn" disabled={o.status === 'resulted'}>Save Result</button>
        </form>
      ))}
      {message && <p>{message}</p>}
    </section>
  );
}

function SetupLink({ link }: { link: string }) {
  return (
    <div className="alert success">
      <b>Account setup link</b>
      <p><a href={link}>{link}</a></p>
      <button className="btn secondary" onClick={() => navigator.clipboard.writeText(link)}>Copy Link</button>
    </div>
  );
}
