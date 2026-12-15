"""End-to-end checks against the in-memory harness (backend/tests/run-e2e.sh): the real HTTP layer and Application services,
fake repositories. Covers routing, authorisation, validation, status codes, the legacy adapter and the password-reset flow.
It does NOT cover the EF repositories or the SQL patches (they need MariaDB)."""
import json, os, sys, time, urllib.error, urllib.request

B = os.environ.get('BASE', 'http://127.0.0.1:5099')
fails = []
n = 0


def call(method, path, body=None, token=None):
    headers = {'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {})}
    req = urllib.request.Request(B + path, method=method, data=(json.dumps(body).encode() if body is not None else None), headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            raw, code = r.read(), r.status
    except urllib.error.HTTPError as e:
        raw, code = e.read(), e.code
    try:
        return code, (json.loads(raw) if raw else None)
    except Exception:
        return code, raw


def legacy(action, body=None, token=None, method=None):
    return call(method or ('POST' if body is not None else 'GET'), f'/index.php?action={action}', body, token)


def check(name, cond, info=''):
    global n
    n += 1
    if not cond:
        fails.append(f'{name} {info}')
        print('FAIL', name, info)
    else:
        print('ok  ', name)


def code_of(b):
    return b.get('code') if isinstance(b, dict) else None


def login(email, pw):
    c, b = call('POST', '/api/v1/auth/login', {'email': email, 'password': pw})
    return b['accessToken'] if c == 200 else None


admin = login('admin@jobhot.test', 'Admin#12345')
emp = login('emp@jobhot.test', 'Employer#123')
seeker = login('seeker@jobhot.test', 'Seeker#12345')
check('logins', admin and emp and seeker, (admin, emp, seeker))
_, lg = legacy('login', {'email': 'admin@jobhot.test', 'password': 'Admin#12345'})
ltoken = lg['data']['token']

# ---- GET /me/recommended-jobs (BUG-14): seekers only, never a job already applied to, bad input is a 400 not a 500
REC = '/api/v1/me/recommended-jobs'
seeker2 = login('seeker2@jobhot.test', 'Seeker#12345')
c, _ = call('GET', REC)
check('recommended: anonymous is 401', c == 401, c)
c, _ = call('GET', REC, token=emp)
check('recommended: employer is 403', c == 403, c)
c, _ = call('GET', REC, token=admin)
check('recommended: admin is 403', c == 403, c)
c, b = call('GET', REC, token=seeker)
check('recommended: the only active job was applied to, so the list is empty', c == 200 and b == [], (c, b))
c, b = call('GET', REC, token=seeker2)
check('recommended: a seeker who applied to nothing sees the active job (not the pending or closed ones)', c == 200 and [j['id'] for j in b] == [1], (c, b))
c, b = call('GET', REC + '?limit=0', token=seeker2)
check('recommended: limit 0 is clamped to 1, not an error', c == 200 and len(b) == 1, (c, b))
c, b = call('GET', REC + '?limit=abc', token=seeker2)
check('recommended: a non-numeric limit is 400', c == 400, (c, b))

# ---- authorisation on every admin route
ADMIN_ROUTES = [('GET', '/stats'), ('GET', '/users'), ('GET', '/jobs'), ('GET', '/categories'), ('GET', '/messages'), ('GET', '/ratings'), ('GET', '/ratings/summary'), ('GET', '/audit-log'),
                ('POST', '/jobs/2/approve'), ('DELETE', '/users/3'), ('PATCH', '/users/3'), ('DELETE', '/jobs/2'), ('POST', '/categories'), ('PUT', '/categories/1'), ('DELETE', '/categories/1')]
for m, p in ADMIN_ROUTES:
    body = {} if m in ('PATCH', 'POST', 'PUT') else None
    c, _ = call(m, '/api/v1/admin' + p, body)
    check(f'anon 401 {m} {p}', c == 401, c)
    c, _ = call(m, '/api/v1/admin' + p, body, token=seeker if m != 'GET' else emp)
    check(f'non-admin 403 {m} {p}', c == 403, c)
for a in ['admin-get-stats', 'admin-get-users', 'approve-job']:
    body = {'job_id': 2} if a == 'approve-job' else None
    c, b = legacy(a, body, token=seeker)
    check(f'legacy non-admin blocked {a}', c == 403 and b['success'] is False, (c, b))
    c, b = legacy(a, body)
    check(f'legacy anon blocked {a}', c == 401, c)

# ---- stats
c, s = call('GET', '/api/v1/admin/stats', token=admin)
check('stats', c == 200 and (s['totalJobs'], s['activeJobs'], s['pendingJobs'], s['totalUsers'], s['totalEmployers'], s['totalSeekers'], s['totalCategories'], s['totalApplications']) == (3, 1, 1, 3, 1, 2, 3, 1), s)
check('stats categoryStats ordered', s['categoryStats'][0]['name'] == 'Công nghệ thông tin' and s['categoryStats'][0]['jobCount'] == 2, s['categoryStats'])
c, l = legacy('admin-get-stats', token=ltoken)
check('legacy stats shape', c == 200 and l['success'] and l['data']['totalJobs'] == 3 and l['data']['categoryStats'][0]['job_count'] == 2, l)

# ---- users: server-side paging + filters
c, u = call('GET', '/api/v1/admin/users', token=admin)
check('users paged envelope, no admins', c == 200 and u['total'] == 3 and u['page'] == 1 and len(u['items']) == 3 and all(x['role'] != 'admin' for x in u['items']), u)
c, u = call('GET', '/api/v1/admin/users?pageSize=2&page=2', token=admin)
check('users page 2 of size 2', c == 200 and u['total'] == 3 and len(u['items']) == 1 and u['pageSize'] == 2, u)
c, u = call('GET', '/api/v1/admin/users?role=employer', token=admin)
check('users role filter', c == 200 and u['total'] == 1 and u['items'][0]['role'] == 'employer', u)
c, u = call('GET', '/api/v1/admin/users?search=' + urllib.request.quote('ứng viên hai'), token=admin)
check('users search (Vietnamese, case-insensitive)', c == 200 and u['total'] == 1 and u['items'][0]['id'] == 4, u)
c, b = call('GET', '/api/v1/admin/users?role=admin', token=admin)
check('users role=admin filter never lists administrators', c == 200 and all(x['role'] != 'admin' for x in b['items']), (c, b))
c, l = legacy('admin-get-users', token=ltoken)
check('legacy users: everything, legacy shape', l['data']['users'][0].keys() >= {'id', 'full_name', 'email', 'role', 'status', 'company', 'position', 'created_at'} and len(l['data']['users']) == 3, l['data']['users'][0])

# ---- user writes
c, _ = call('PATCH', '/api/v1/admin/users/4', {'status': 'suspended'}, admin)
check('suspend user', c == 204, c)
c, b = call('POST', '/api/v1/auth/login', {'email': 'seeker2@jobhot.test', 'password': 'Seeker#12345'})
check('suspended cannot log in', c in (401, 403), (c, b))
c, _ = call('PATCH', '/api/v1/admin/users/4', {'status': 'active'}, admin)
check('reactivate', c == 204, c)
c, b = call('PATCH', '/api/v1/admin/users/1', {'status': 'suspended'}, admin)
check('cannot touch admin (403)', c == 403, (c, b))
c, b = call('PATCH', '/api/v1/admin/users/999', {'status': 'active'}, admin)
check('missing user 404', c == 404, (c, b))
c, b = call('PATCH', '/api/v1/admin/users/3', {'role': 'admin'}, admin)
check('cannot promote to admin', c == 403 and code_of(b) == 'admin.role_not_assignable', (c, b))
c, b = call('PATCH', '/api/v1/admin/users/3', {'status': 'banana'}, admin)
check('invalid status 400', c == 400, (c, b))
c, b = call('PATCH', '/api/v1/admin/users/3', {'email': 'emp@jobhot.test'}, admin)
check('duplicate email 409', c == 409, (c, b))
c, b = call('PATCH', '/api/v1/admin/users/3', {'email': 'not-an-email'}, admin)
check('bad email 400', c == 400, (c, b))
c, b = call('PATCH', '/api/v1/admin/users/3', {}, admin)
check('empty patch 400', c == 400, (c, b))
c, b = call('PATCH', '/api/v1/admin/users/3', {'fullName': '  Ứng Viên Mới '}, admin)
c2, u = call('GET', '/api/v1/admin/users', token=admin)
check('rename + trim', c == 204 and any(x['fullName'] == 'Ứng Viên Mới' for x in u['items']), (c, [x['fullName'] for x in u['items']]))
c, b = legacy('admin-update-user', {'id': 3, 'full_name': 'Ứng Viên'}, ltoken)
check('legacy update-user', c == 200 and b['message'] == 'Cập nhật người dùng thành công.', b)
c, b = legacy('admin-update-user', {'full_name': 'x'}, ltoken)
check('legacy update-user missing id', c == 400, (c, b))

# ---- jobs / approve
c, j = call('GET', '/api/v1/admin/jobs', token=admin)
check('admin jobs list (paged, with application counts)', c == 200 and j['total'] == 3 and j['items'][0]['id'] == 3 and next(x for x in j['items'] if x['id'] == 1)['applicationCount'] == 1, j)
c, j = call('GET', '/api/v1/admin/jobs?status=pending', token=admin)
check('jobs status filter', c == 200 and j['total'] == 1 and j['items'][0]['id'] == 2, j)
c, j = call('GET', '/api/v1/admin/jobs?search=marketing', token=admin)
check('jobs search', c == 200 and j['total'] == 1 and j['items'][0]['id'] == 3, j)
c, l = legacy('admin-get-jobs', token=ltoken)
check('legacy jobs shape', l['data']['jobs'][0].keys() >= {'id', 'title', 'company', 'location', 'work_type', 'level', 'salary', 'status', 'created_at', 'deadline', 'applicants', 'category_name', 'category_icon'}, l['data']['jobs'][0])


def public_ids():
    _, pub = call('GET', '/api/v1/jobs')
    return [x['id'] for x in (pub['items'] if isinstance(pub, dict) else pub)]


check('pending job not public', 2 not in public_ids())
c, _ = call('POST', '/api/v1/admin/jobs/2/approve', token=admin)
check('approve 204', c == 204, c)
check('approved job now public', 2 in public_ids())
c, b = call('POST', '/api/v1/admin/jobs/2/approve', token=admin)
check('approving an active job is 409 (no silent no-op)', c == 409 and code_of(b) == 'job.already_active', (c, b))
c, b = call('POST', '/api/v1/admin/jobs/999/approve', token=admin)
check('approve missing 404', c == 404, (c, b))
c, b = legacy('approve-job', {'job_id': 3}, ltoken)
check('legacy approve-job', c == 200 and b['message'] == 'Đã duyệt tin tuyển dụng.', b)
c, b = legacy('approve-job', {}, ltoken)
check('legacy approve-job missing id 400', c == 400, (c, b))
c, _ = call('PATCH', '/api/v1/admin/jobs/3', {'status': 'closed', 'salary': ''}, admin)
check('close + clear salary', c == 204, c)
c, b = call('PATCH', '/api/v1/admin/jobs/3', {'status': 'weird'}, admin)
check('job invalid status 400', c == 400, (c, b))
c, b = call('PATCH', '/api/v1/admin/jobs/3', {'title': '  '}, admin)
check('job empty title 400', c == 400, (c, b))
c, b = legacy('admin-update-job', {'id': 3, 'title': 'Marketing Lead', 'status': 'active'}, ltoken)
check('legacy update-job', c == 200 and b['message'] == 'Cập nhật bài đăng thành công.', b)
c, b = legacy('admin-update-job', {'id': 999, 'title': 'x'}, ltoken)
check('legacy update missing job 404', c == 404 and b['success'] is False, (c, b))
c, b = legacy('delete-job', {'job_id': 3}, ltoken)
check('legacy delete-job', c == 200 and b['message'] == 'Đã xóa tin tuyển dụng.', b)
c, b = legacy('admin-delete-job', {'id': 3}, ltoken)
check('delete again 404', c == 404, (c, b))
c, _ = call('DELETE', '/api/v1/admin/jobs/2', token=admin)
check('REST delete job', c == 204, c)

# ---- categories
c, b = call('POST', '/api/v1/admin/categories', {'name': 'Nhân sự', 'icon': '👥'}, admin)
check('add category 201', c == 201 and b['id'] > 0, (c, b))
cid = b['id']
c, b = call('POST', '/api/v1/admin/categories', {'name': 'nhân sự'}, admin)
check('duplicate (case-insensitive) 409', c == 409, (c, b))
c, b = call('POST', '/api/v1/admin/categories', {'name': '  '}, admin)
check('empty name 400', c == 400, (c, b))
c, b = call('POST', '/api/v1/admin/categories', {'name': 'Y tế', 'icon': '123456789012'}, admin)
check('icon > 10 chars 400', c == 400, (c, b))
c, b = call('POST', '/api/v1/admin/categories', {'name': 'Y tế'}, admin)
c2, cats = call('GET', '/api/v1/admin/categories', token=admin)
check('default icon', c == 201 and any(x['name'] == 'Y tế' and x['icon'] == '📂' for x in cats), cats)
check('categories carry job counts', next(x for x in cats if x['id'] == 1)['jobCount'] == 1, cats)
c, b = call('PUT', f'/api/v1/admin/categories/{cid}', {'name': 'Nhân sự & Tuyển dụng', 'icon': '🧑‍💼'}, admin)
check('update category', c == 204, (c, b))
c, b = call('PUT', f'/api/v1/admin/categories/{cid}', {'name': 'Marketing'}, admin)
check('rename to taken 409', c == 409, (c, b))
c, b = call('PUT', '/api/v1/admin/categories/999', {'name': 'Zzz'}, admin)
check('update missing 404', c == 404, (c, b))
c, l = legacy('admin-get-categories', token=ltoken)
check('legacy categories shape', l['data']['categories'][0].keys() >= {'id', 'name', 'icon', 'created_at'}, l)
c, b = legacy('admin-add-category', {'name': 'Pháp lý', 'icon': '⚖️'}, ltoken)
check('legacy add category', c == 200 and b['message'] == 'Thêm danh mục thành công.' and b['data']['id'] > 0, b)
c, b = legacy('admin-update-category', {'id': cid, 'name': 'HR', 'icon': '👥'}, ltoken)
check('legacy update category', c == 200 and b['message'] == 'Cập nhật danh mục thành công.', b)
c, b = legacy('admin-delete-category', {'id': 1}, ltoken)
check('legacy delete category', c == 200 and b['message'] == 'Đã xóa danh mục.', b)
c, b = legacy('admin-delete-category', {'id': 1}, ltoken)
check('delete category twice 404', c == 404, (c, b))
c, j = call('GET', '/api/v1/admin/jobs', token=admin)
check('jobs keep existing, uncategorised', all(x['categoryName'] is None for x in j['items'] if x['id'] == 1), j)

# ---- inbox + audit trail
c, _ = call('POST', '/api/v1/contact', {'name': 'Khách', 'email': 'guest@x.test', 'message': 'Xin chào, cần hỗ trợ'})
check('contact form accepted', c == 202, c)
c, _ = call('POST', '/api/v1/ratings', {'rating': 4, 'comment': 'Tốt'})
check('rating accepted', c == 201, c)
c, m = call('GET', '/api/v1/admin/messages', token=admin)
check('admin sees the message, no IP leaked', c == 200 and m['total'] == 1 and m['items'][0]['email'] == 'guest@x.test' and 'ip' not in json.dumps(m).lower(), m)
c, m = call('GET', '/api/v1/admin/messages?search=zzz-nothing', token=admin)
check('message search miss', c == 200 and m['total'] == 0, m)
c, r = call('GET', '/api/v1/admin/ratings/summary', token=admin)
check('rating summary', c == 200 and r['count'] == 1 and r['average'] == 4 and r['distribution'] == [0, 0, 0, 1, 0], r)
c, r = call('GET', '/api/v1/admin/ratings?rating=5', token=admin)
check('ratings star filter', c == 200 and r['total'] == 0, r)
c, a = call('GET', '/api/v1/admin/audit-log?pageSize=100', token=admin)
actions = [x['action'] for x in a['items']] if c == 200 else []
check('audit trail records the writes above, newest first', c == 200 and a['total'] >= 8 and a['items'][0]['id'] > a['items'][-1]['id'] and all(x['adminEmail'] == 'admin@jobhot.test' for x in a['items']), (c, actions))
check('audit trail names the target even for deleted rows', any(x['targetType'] == 'job' and x['targetLabel'] and 'Marketing' in x['targetLabel'] for x in a['items']), a['items'][:3])
n_before = a['total']
call('PATCH', '/api/v1/admin/users/999', {'status': 'active'}, admin)
call('POST', '/api/v1/admin/jobs/999/approve', token=admin)
c, a = call('GET', '/api/v1/admin/audit-log', token=admin)
check('failed writes are not audited', a['total'] == n_before, (n_before, a['total']))
c, b = call('GET', '/api/v1/admin/audit-log?pageSize=1000', token=admin)
check('page size is clamped, not an error', c == 200 and b['pageSize'] <= 100, b)

# ---- delete user (employer): closes their jobs
c, b = call('DELETE', '/api/v1/admin/users/1', token=admin)
check('cannot delete admin 403', c == 403, (c, b))
c, b = legacy('admin-delete-user', {'id': 2}, ltoken)
check('legacy delete employer', c == 200 and b['message'] == 'Đã xóa người dùng.', b)
c, j = call('GET', '/api/v1/admin/jobs', token=admin)
check('employer jobs closed', all(x['status'] == 'closed' for x in j['items']), j)
c, b = call('DELETE', '/api/v1/admin/users/2', token=admin)
check('delete user twice 404', c == 404, (c, b))
c, _ = call('GET', '/api/v1/admin/stats', token=emp)
check('deleted employer token is dead', c in (401, 403), c)

# ---- password reset (REST)
RESET = '/api/v1/auth/password-reset'
c, _ = call('POST', RESET, {'email': 'nope@nowhere.test'})
check('unknown email still 202 (no enumeration)', c == 202, c)
c, b = call('POST', RESET, {'email': 'bad'})
check('bad email 400', c == 400, (c, b))
c, _ = call('POST', RESET, {'email': 'seeker@jobhot.test'})
check('forgot 202', c == 202, c)
c, _ = call('POST', RESET, {'email': 'seeker@jobhot.test'})
check('cool-down: second request still 202', c == 202, c)


def sent():
    return call('GET', '/__test/codes')[1]


def age(sec):
    call('GET', f'/__test/age?seconds={sec}')


def last_code(email):
    return [x for x in sent() if x['to'] == email][-1]['code']


code = last_code('seeker@jobhot.test')
check('exactly one mail despite two requests (cool-down)', len([x for x in sent() if x['to'] == 'seeker@jobhot.test']) == 1, sent())
check('unknown email: no mail sent', not [x for x in sent() if x['to'] == 'nope@nowhere.test'])
rec = [o for o in call('GET', '/__test/resets')[1] if o['email'] == 'seeker@jobhot.test'][-1]
check('code stored hashed, not in clear', rec['otpHash'] != code and len(rec['otpHash']) == 64, rec)

old_token = login('seeker@jobhot.test', 'Seeker#12345')
c, _ = call('GET', '/api/v1/me', token=old_token)
check('session works before the reset', c == 200, c)

wrong = '000000' if code != '000000' else '111111'
c, b = call('POST', RESET + '/verify', {'email': 'seeker@jobhot.test', 'otp': wrong})
check('wrong code 400', c == 400 and code_of(b) == 'auth.otp_invalid', (c, b))
c, b = call('POST', RESET + '/verify', {'email': 'nope@nowhere.test', 'otp': '123456'})
check('unknown email: same 400 as a wrong code', c == 400 and code_of(b) == 'auth.otp_invalid', (c, b))
c, b = call('POST', RESET + '/verify', {'email': 'seeker@jobhot.test', 'otp': code})
check('right code -> token', c == 200 and len(b['verificationToken']) > 20, (c, b))
proof = b['verificationToken']
rec = [o for o in call('GET', '/__test/resets')[1] if o['email'] == 'seeker@jobhot.test'][-1]
check('token stored hashed too', rec['resetTokenHash'] and rec['resetTokenHash'] != proof, rec)
c, b = call('POST', RESET + '/verify', {'email': 'seeker@jobhot.test', 'otp': code})
check('code is single-use', c == 400, (c, b))

CONFIRM = RESET + '/confirm'
NEW = 'NewPassw0rd!'
c, b = call('POST', CONFIRM, {'email': 'seeker@jobhot.test', 'password': 'short', 'verificationToken': proof})
check('weak password 400', c == 400, (c, b))
c, b = call('POST', CONFIRM, {'email': 'seeker@jobhot.test', 'password': NEW, 'verificationToken': proof + 'x'})
check('forged token 401', c == 401, (c, b))
c, b = call('POST', CONFIRM, {'email': 'emp2@x.test', 'password': NEW, 'verificationToken': proof})
check('token bound to another email: 401', c == 401, (c, b))
c, b = call('POST', CONFIRM, {'email': 'seeker@jobhot.test', 'password': NEW})
check('missing token 400', c == 400, (c, b))
time.sleep(1.2)  # the token's issue time has whole-second precision (SEC-16)
c, b = call('POST', CONFIRM, {'email': 'seeker@jobhot.test', 'password': NEW, 'verificationToken': proof})
check('reset 204', c == 204, (c, b))
c, b = call('POST', CONFIRM, {'email': 'seeker@jobhot.test', 'password': 'AnotherPass1!', 'verificationToken': proof})
check('reset token is single-use', c == 401, (c, b))
c, b = call('POST', '/api/v1/auth/login', {'email': 'seeker@jobhot.test', 'password': NEW})
check('login with new password', c == 200, (c, b))
fresh = b['accessToken']
c, b = call('POST', '/api/v1/auth/login', {'email': 'seeker@jobhot.test', 'password': 'Seeker#12345'})
check('old password rejected', c in (400, 401), (c, b))
c, b = call('GET', '/api/v1/me', token=old_token)
check('SEC-16: session issued before the reset is revoked', c == 401 and code_of(b) == 'auth.session_revoked', (c, b))
check('SEC-16: ...but a session issued after it works', call('GET', '/api/v1/me', token=fresh)[0] == 200)

# brute force: 5 wrong guesses burn the code
age(60)
call('POST', RESET, {'email': 'seeker2@jobhot.test'})
code2 = last_code('seeker2@jobhot.test')
wrong = '000000' if code2 != '000000' else '111111'
for _ in range(5):
    call('POST', RESET + '/verify', {'email': 'seeker2@jobhot.test', 'otp': wrong})
c, b = call('POST', RESET + '/verify', {'email': 'seeker2@jobhot.test', 'otp': code2})
check('code burned after 5 wrong guesses', c == 400, (c, b))

# expiry
age(60)
call('POST', RESET, {'email': 'seeker2@jobhot.test'})
code3 = last_code('seeker2@jobhot.test')
age(301)
c, b = call('POST', RESET + '/verify', {'email': 'seeker2@jobhot.test', 'otp': code3})
check('expired code rejected', c == 400, (c, b))

# per-account hourly cap (5 per hour) on top of the cool-down
before = len([x for x in sent() if x['to'] == 'seeker2@jobhot.test'])
for _ in range(8):
    age(50)
    call('POST', RESET, {'email': 'seeker2@jobhot.test'})
after = len([x for x in sent() if x['to'] == 'seeker2@jobhot.test'])
check('hourly cap stops mail flooding', 0 < after - before < 8, (before, after))

# ---- legacy reset flow (what the current Forgot Password page calls)
age(4000)
c, b = legacy('forgot-password', {'email': 'seeker2@jobhot.test'})
check('legacy forgot-password', c == 200 and b['success'], (c, b))
c, b = legacy('forgot-password', {'email': 'ghost@x.test'})
check('legacy forgot unknown: same success shape', c == 200 and b['success'], (c, b))
code4 = last_code('seeker2@jobhot.test')
c, b = legacy('verify-otp', {'email': 'seeker2@jobhot.test', 'otp': code4})
check('legacy verify-otp', c == 200 and b['success'] and b['data']['verificationToken'], (c, b))
p2 = b['data']['verificationToken']
c, b = legacy('reset-password', {'email': 'seeker2@jobhot.test', 'password': 'Legacy#Pass99', 'verificationToken': p2})
check('legacy reset-password', c == 200 and b['message'] == 'Đặt lại mật khẩu thành công.', (c, b))
c, b = legacy('login', {'email': 'seeker2@jobhot.test', 'password': 'Legacy#Pass99'})
check('legacy login with reset password', c == 200 and b['success'], (c, b))
c, b = legacy('verify-otp', {'email': 'seeker2@jobhot.test'})
check('legacy verify missing otp 400', c == 400, (c, b))

# ---- CORS for a split-origin deployment (VER-02): the SPA on https://app.jobhot.test calls this API on another origin.
# run-e2e.sh starts the harness with Cors__AllowedOrigins__0=https://app.jobhot.test.
SPA_ORIGIN = 'https://app.jobhot.test'


def cors(method, path, origin, extra=None):
    req = urllib.request.Request(B + path, method=method, headers={'Origin': origin, **(extra or {})})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.headers


c, h = cors('OPTIONS', '/api/v1/categories', SPA_ORIGIN, {'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type'})
allowed = (h.get('Access-Control-Allow-Headers') or '').lower()
check('CORS preflight from the SPA origin succeeds', c in (200, 204) and h.get('Access-Control-Allow-Origin') == SPA_ORIGIN, (c, dict(h)))
check('CORS preflight allows Authorization + Content-Type', 'authorization' in allowed and 'content-type' in allowed, allowed)
check('CORS preflight is cacheable', (h.get('Access-Control-Max-Age') or '').isdigit() and int(h['Access-Control-Max-Age']) >= 600, h.get('Access-Control-Max-Age'))
c, h = cors('GET', '/api/v1/categories', SPA_ORIGIN)
exposed = (h.get('Access-Control-Expose-Headers') or '').lower()
check('CORS exposes Content-Disposition (CV download file name) and Retry-After to the SPA', c == 200 and 'content-disposition' in exposed and 'retry-after' in exposed, (c, exposed))
c, h = cors('GET', '/api/v1/categories', 'https://evil.test')
check('CORS: an origin that is not configured gets no CORS headers', h.get('Access-Control-Allow-Origin') is None, dict(h))

# ---- Unlisted-origin gate (NEW-136): a browser page on a site that is not listed must not be able to make the API ACT, only (not) read.
def post_from(method, path, origin):
    req = urllib.request.Request(B + path, method=method, data=b'{}', headers={'Origin': origin, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


c, raw = post_from('POST', '/api/v1/auth/login', 'https://evil.test')
check('Origin gate: POST from an unlisted origin is refused (403 forbidden_origin)', c == 403 and b'forbidden_origin' in raw, (c, raw))
c, raw = post_from('PATCH', '/api/v1/me', 'https://evil.test')
check('Origin gate: PATCH from an unlisted origin is refused before authentication', c == 403, (c, raw))
c, raw = post_from('DELETE', '/api/v1/me', 'https://evil.test')
check('Origin gate: DELETE from an unlisted origin is refused', c == 403, (c, raw))
c, raw = post_from('POST', '/api/v1/auth/login', 'null')
check('Origin gate: the "null" origin of a sandboxed page is refused', c == 403, (c, raw))
c, raw = post_from('POST', '/api/v1/auth/login', 'https://app.jobhot.test, https://evil.test')
check('Origin gate: a repeated / comma-joined Origin header is refused', c == 403, (c, raw))
c, raw = post_from('POST', '/api/v1/auth/login', SPA_ORIGIN)
check('Origin gate: POST from the listed SPA origin reaches the endpoint (any answer but 403)', c != 403, (c, raw))
c, raw = post_from('POST', '/api/v1/auth/login', SPA_ORIGIN.upper().replace('HTTPS', 'https'))
check('Origin gate: the listed origin is matched case-insensitively', c != 403, (c, raw))
c, raw = post_from('POST', '/api/v1/auth/login', B)
check('Origin gate: POST from the API\'s own origin is allowed (same-origin deployments)', c != 403, (c, raw))
c, _ = call('POST', '/api/v1/auth/login', {})
check('Origin gate: a request with no Origin header (curl, server to server) is not affected', c != 403, c)
c, h = cors('GET', '/api/v1/categories', 'https://evil.test')
check('Origin gate: a GET from an unlisted origin still runs (CORS only withholds the answer from the page)', c == 200 and h.get('Access-Control-Allow-Origin') is None, (c, dict(h)))
c, h = cors('OPTIONS', '/api/v1/categories', 'https://evil.test', {'Access-Control-Request-Method': 'POST'})
check('Origin gate: a preflight from an unlisted origin gets no allow headers', h.get('Access-Control-Allow-Origin') is None and h.get('Access-Control-Allow-Methods') is None, (c, dict(h)))
c, h = cors('OPTIONS', '/api/v1/categories', SPA_ORIGIN, {'Access-Control-Request-Method': 'POST'})
check('CORS: credentials are not enabled unless configured', h.get('Access-Control-Allow-Credentials') is None, dict(h))

print(f'\n{n - len(fails)}/{n} passed')
if fails:
    print('FAILED:', *fails, sep='\n  ')
    sys.exit(1)
