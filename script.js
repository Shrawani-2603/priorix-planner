/* Planora — Personal Productivity Planner
   Interactions are handled here. Data is saved in this browser with LocalStorage. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'littleByLittlePlanner_v1';
  const localDateKey = (date = new Date()) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };
  const todayKey = localDateKey();
  const defaults = {
    habits: [
      { name: 'Wake up on time' }, { name: 'Drink 2L water' },
      { name: 'Read for 20 minutes' }, { name: 'Exercise / walk' },
      { name: 'No phone during study' }
    ],
    tasks: [], sessions: [], studySeconds: 0, studyByDate: {}, weekly: {}, goals: [], profile: { name: '', focus: '' }, theme: 'light'
  };
  const cloneDefaults = () => JSON.parse(JSON.stringify(defaults));
  function loadData() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || typeof saved !== 'object') return cloneDefaults();
      return {
        ...cloneDefaults(), ...saved,
        habits: (Array.isArray(saved.habits) ? saved.habits : defaults.habits)
          .map(h => { const habit = typeof h === 'string' ? { name: h } : { ...h }; habit.history = Array.isArray(habit.history) ? habit.history : (habit.doneDate ? [habit.doneDate] : []); return habit; }),
        tasks: Array.isArray(saved.tasks) ? saved.tasks.map(task => ({ ...task, date: task.date || localDateKey() })) : [],
        sessions: Array.isArray(saved.sessions) ? saved.sessions.map(session => ({ ...session, date: session.date || localDateKey() })) : [],
        studyByDate: saved.studyByDate && typeof saved.studyByDate === 'object' ? saved.studyByDate : { [localDateKey()]: Number(saved.studySeconds) || 0 },
        weekly: saved.weekly && typeof saved.weekly === 'object' ? saved.weekly : {},
        goals: Array.isArray(saved.goals) ? saved.goals : [],
        profile: saved.profile && typeof saved.profile === 'object' ? { ...defaults.profile, ...saved.profile } : { ...defaults.profile },
        theme: saved.theme === 'dark' ? 'dark' : 'light'
      };
    } catch (error) {
      console.warn('Could not load planner data:', error);
      return cloneDefaults();
    }
  }
  let data = loadData();
  const originalLocalSnapshot = localStorage.getItem(STORAGE_KEY);
  let cloudUser = null, cloudReady = false, cloudUnsubscribe = null, cloudSaveTimer = null, cloudApplying = false, authMode = 'login', cloudConflict = false;
  let timerSeconds = 25 * 60;
  let timerInterval = null;
  let timerRunning = false;
  let toastTimeout;

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
    catch (error) { console.error('Could not save planner data:', error); showToast('Browser storage is unavailable.'); }
    scheduleCloudSave();
  }
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
  }
  function showToast(message) {
    const toast = $('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast.classList.remove('show'), 2200);
  }
  function habitDoneCount() { return data.habits.filter(h => h.doneDate === todayKey).length; }
  function todaysTasks() { return data.tasks.filter(task => (task.date || todayKey) === todayKey); }
  function taskDoneCount() { return todaysTasks().filter(task => task.done).length; }
  function totalStudySeconds() { return Number(data.studyByDate[todayKey]) || 0; }
  function getHabitStreak(habit) {
    const dates = new Set((habit.history || []).filter(Boolean));
    if (!dates.has(todayKey)) return 0;
    let streak = 0; const cursor = new Date(); cursor.setHours(0,0,0,0);
    while (dates.has(localDateKey(cursor))) { streak++; cursor.setDate(cursor.getDate()-1); }
    return streak;
  }
  function applyTheme() { document.body.classList.toggle('dark-mode', data.theme === 'dark'); const toggle=$('theme-toggle'); if(toggle) toggle.checked=data.theme==='dark'; }
  let calendarDate = new Date(); calendarDate.setDate(1); let selectedCalendarDate = todayKey;
  function formatStudy(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : `${m}m`;
  }
  function render() {
    const now = new Date();
    if ($('profile-name') && document.activeElement !== $('profile-name')) $('profile-name').value=data.profile.name||'';
    if ($('profile-focus') && document.activeElement !== $('profile-focus')) $('profile-focus').value=data.profile.focus||'';
    $('full-date').textContent = now.toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric', year:'numeric' }).toUpperCase();
    $('date-pill').textContent = now.toLocaleDateString(undefined, { month:'short', day:'numeric' });
    const hour = now.getHours();
    const displayName = (data.profile.name || '').trim();
    $('greeting').innerHTML = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}${displayName ? ', ' + escapeHTML(displayName) : ', welcome back'} <span>♡</span>`;

    const habitsDone = habitDoneCount();
    const tasksDone = taskDoneCount();
    $('habit-stat').textContent = `${habitsDone} / ${data.habits.length}`;
    $('study-stat').textContent = formatStudy(totalStudySeconds());
    $('task-stat').textContent = `${tasksDone} / ${todaysTasks().length}`;
    const totalItems = data.habits.length + todaysTasks().length;
    const percentage = totalItems ? Math.round((habitsDone + tasksDone) / totalItems * 100) : 0;
    $('progress-number').textContent = `${percentage}%`;
    $('progress-fill').style.width = `${percentage}%`;
    renderDashboard();
    $('habit-count').textContent = `${habitsDone}/${data.habits.length}`;

    $('habit-list').innerHTML = data.habits.length ? data.habits.map((habit, index) => `
      <div class="habit-item ${habit.doneDate === todayKey ? 'done' : ''}">
        <input class="habit-check" type="checkbox" data-habit="${index}" ${habit.doneDate === todayKey ? 'checked' : ''} aria-label="Mark ${escapeHTML(habit.name)} complete">
        <span class="habit-name">${escapeHTML(habit.name)}</span><small class="habit-streak">🔥 ${getHabitStreak(habit)} day streak</small>
        <button type="button" class="delete-btn" data-delete-habit="${index}" aria-label="Delete habit">×</button>
      </div>`).join('') : '<p class="empty-state">Add a small habit to begin ♡</p>';

    $('streak-summary').innerHTML = data.habits.length ? `<strong>🔥 ${Math.max(0,...data.habits.map(getHabitStreak))} day best streak</strong><span>Keep showing up for yourself.</span>` : '';
    $('task-list').innerHTML = todaysTasks().length ? todaysTasks().slice().sort((a,b) => String(a.time).localeCompare(String(b.time))).map(task => `
      <div class="task-item ${task.done ? 'done' : ''}">
        <input type="checkbox" data-task="${task.id}" ${task.done ? 'checked' : ''} aria-label="Mark task complete">
        <span class="task-text">${escapeHTML(task.text)}</span><span class="task-meta">${escapeHTML(task.time || '')}</span>
        <span class="priority ${String(task.priority || 'Gentle').toLowerCase().replace(' ', '-')}">${escapeHTML(task.priority || 'Gentle')}</span>
        <button type="button" class="delete-btn" data-delete-task="${task.id}" aria-label="Delete task">×</button>
      </div>`).join('') : '<p class="empty-state">Your day is a blank page. Add your first plan ✧</p>';

    $('study-total').textContent = `${String(Math.floor(totalStudySeconds()/3600)).padStart(2,'0')}:${String(Math.floor((totalStudySeconds()%3600)/60)).padStart(2,'0')}`;
    $('session-list').innerHTML = data.sessions.length ? data.sessions.slice(-3).reverse().map(session => `
      <div class="session-item"><span>${escapeHTML(session.subject)}</span><strong>${Number(session.minutes)} min</strong></div>`).join('') : '<p class="empty-state">Your study sessions will appear here.</p>';
    renderWeek();
    renderWeeklyPlanner();
    renderGoals();
    renderCalendar(); renderAnalytics(); applyTheme();
  }

  function renderDashboard() {
    const priorityTasks = todaysTasks().filter(task => !task.done).sort((a,b) => ({'Must do':0,'Important':1,'Gentle':2}[a.priority] ?? 2)-({'Must do':0,'Important':1,'Gentle':2}[b.priority] ?? 2)).slice(0,4);
    $('dashboard-priorities').innerHTML = priorityTasks.length ? priorityTasks.map(task=>`<div class="dash-task"><span class="priority ${String(task.priority||'Gentle').toLowerCase().replace(' ','-')}">${escapeHTML(task.priority||'Gentle')}</span><span>${escapeHTML(task.text)}</span></div>`).join('') : '<p class="empty-state">No pending tasks today. Enjoy the breathing space ✦</p>';
    const due = data.tasks.filter(task=>!task.done && task.date && task.date < todayKey).length;
    const focus = data.profile.focus ? escapeHTML(data.profile.focus) : 'Set a focus in Settings';
    $('dashboard-insights').innerHTML = `<div class="insight-line"><strong>${todaysTasks().filter(t=>!t.done).length}</strong><span>tasks left today</span></div><div class="insight-line"><strong>${due}</strong><span>overdue tasks</span></div><div class="insight-line"><strong>${focus}</strong><span>your current focus</span></div>`;
  }
  function renderCalendar() {
    const year=calendarDate.getFullYear(), month=calendarDate.getMonth();
    $('calendar-month-label').textContent=calendarDate.toLocaleDateString(undefined,{month:'long',year:'numeric'});
    const first=new Date(year,month,1), offset=(first.getDay()+6)%7, days=new Date(year,month+1,0).getDate();
    const names=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']; let html=names.map(n=>`<div class="calendar-weekday">${n}</div>`).join('');
    for(let i=0;i<offset;i++) html+='<div class="calendar-cell muted"></div>';
    for(let day=1;day<=days;day++) { const d=new Date(year,month,day); const key=localDateKey(d); const count=data.tasks.filter(t=>t.date===key).length; html+=`<button type="button" class="calendar-cell ${key===todayKey?'today':''} ${key===selectedCalendarDate?'selected':''}" data-calendar-date="${key}"><span>${day}</span>${count?`<i>${count} task${count===1?'':'s'}</i>`:''}</button>`; }
    $('calendar-grid').innerHTML=html;
    const selected=new Date(selectedCalendarDate+'T12:00:00'); $('calendar-selected-title').textContent=selected.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
    const tasks=data.tasks.filter(t=>t.date===selectedCalendarDate);
    $('calendar-day-tasks').innerHTML=tasks.length?tasks.map(t=>`<div class="calendar-task ${t.done?'done':''}"><span>${escapeHTML(t.text)}</span><small>${escapeHTML(t.priority||'Gentle')}</small></div>`).join(''):'<p class="empty-state">No tasks planned for this date.</p>';
  }
  function renderAnalytics() {
    const last7=[]; for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const key=localDateKey(d);last7.push({key,label:d.toLocaleDateString(undefined,{weekday:'short'}),tasks:data.tasks.filter(t=>t.date===key&&t.done).length,study:Number(data.studyByDate[key])||0});}
    const completed=last7.reduce((n,d)=>n+d.tasks,0), minutes=Math.round(last7.reduce((n,d)=>n+d.study,0)/60), habitChecks=last7.reduce((n,d)=>n+(Number(data.weekly[d.key])||0),0);
    $('analytics-grid').innerHTML=`<article><strong>${completed}</strong><span>Tasks completed</span></article><article><strong>${minutes}</strong><span>Focus minutes</span></article><article><strong>${habitChecks}</strong><span>Habit check-ins</span></article>`;
    const max=Math.max(1,...last7.map(d=>d.tasks)); $('analytics-bars').innerHTML=last7.map(d=>`<div class="analytics-bar-col"><div class="analytics-bar-track"><i style="height:${Math.max(5,d.tasks/max*100)}%"></i></div><span>${d.label}</span><small>${d.tasks}</small></div>`).join('');
  }

  function renderWeek() {
    const today = new Date();
    let sum = 0;
    let chart = '';
    for (let offset = 6; offset >= 0; offset--) {
      const day = new Date(today);
      day.setDate(today.getDate() - offset);
      const key = localDateKey(day);
      const count = Number(data.weekly[key]) || 0;
      sum += count;
      const height = Math.min(100, count * 20);
      chart += `<div class="day-column"><div class="bar-track"><div class="bar-fill" style="height:${height}%"></div></div><span>${day.toLocaleDateString(undefined,{weekday:'short'})}</span></div>`;
    }
    $('week-chart').innerHTML = chart;
    $('week-total').textContent = `${sum} completed`;
  }

  // Weekly planner helpers: weeks begin on Monday.
  let weekOffset = 0;
  function getWeekStart(offset = weekOffset) {
    const date = new Date(); date.setHours(0,0,0,0);
    const day = (date.getDay() + 6) % 7; date.setDate(date.getDate() - day + offset * 7); return date;
  }
  function dateKey(date) { return localDateKey(date); }
  function renderWeeklyPlanner() {
    const start = getWeekStart(); const end = new Date(start); end.setDate(start.getDate() + 6);
    $('weekly-range').textContent = `${start.toLocaleDateString(undefined,{month:'short',day:'numeric'})} – ${end.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}`;
    const selected = $('weekly-date'); selected.min = dateKey(start); selected.max = dateKey(end);
    if (!selected.value || selected.value < selected.min || selected.value > selected.max) selected.value = (todayKey >= selected.min && todayKey <= selected.max) ? todayKey : selected.min;
    const days = [];
    for (let i=0;i<7;i++) { const date=new Date(start); date.setDate(start.getDate()+i); const key=dateKey(date); const items=data.tasks.filter(task=>task.date===key).sort((a,b)=>String(a.time||'').localeCompare(String(b.time||'')));
      days.push(`<section class="weekly-day"><div class="weekly-day-head"><strong>${date.toLocaleDateString(undefined,{weekday:'long'})}</strong><span>${date.toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span></div>${items.length ? items.map(task=>`<div class="weekly-task ${task.done?'done':''}"><input type="checkbox" data-week-task="${task.id}" ${task.done?'checked':''} aria-label="Complete ${escapeHTML(task.text)}"><span>${escapeHTML(task.text)}</span><small>${escapeHTML(task.priority||'Gentle')}</small><button type="button" class="delete-btn" data-week-delete="${task.id}" aria-label="Delete task">×</button></div>`).join('') : '<p class="empty-state">Nothing planned yet</p>'}</section>`);
    }
    $('weekly-list').innerHTML = days.join('');
  }
  function renderGoals() {
    const completed=data.goals.filter(goal=>goal.done).length;
    $('goal-count').textContent=`${completed} / ${data.goals.length} completed`;
    $('goal-list').innerHTML=data.goals.length ? data.goals.map(goal=>`<article class="goal-item ${goal.done?'done':''}"><label class="goal-check-wrap"><input type="checkbox" data-goal="${goal.id}" ${goal.done?'checked':''}><span class="goal-check"></span></label><div class="goal-copy"><strong>${escapeHTML(goal.title)}</strong><p>${goal.year}${goal.milestone ? ` · First milestone: ${escapeHTML(goal.milestone)}` : ''}</p></div><button type="button" class="delete-btn" data-goal-delete="${goal.id}" aria-label="Delete goal">×</button></article>`).join('') : '<p class="empty-state">Your goals will appear here. Start with one meaningful goal ✦</p>';
  }

  // Habit actions
  $('habit-form').addEventListener('submit', event => {
    event.preventDefault();
    const input = $('habit-input');
    const name = input.value.trim();
    if (!name) { showToast('Please type a habit first.'); input.focus(); return; }
    data.habits.push({ name }); input.value = '';
    persist(); render(); showToast('A new little promise added ♡');
  });
  $('habit-list').addEventListener('change', event => {
    if (!event.target.matches('[data-habit]')) return;
    const habit = data.habits[Number(event.target.dataset.habit)];
    if (!habit) return;
    if (event.target.checked) {
      habit.doneDate = todayKey;
      habit.history = Array.isArray(habit.history) ? habit.history : []; if (!habit.history.includes(todayKey)) habit.history.push(todayKey);
      data.weekly[todayKey] = (Number(data.weekly[todayKey]) || 0) + 1;
    } else {
      habit.doneDate = '';
      habit.history = (habit.history || []).filter(date => date !== todayKey);
      data.weekly[todayKey] = Math.max(0, (Number(data.weekly[todayKey]) || 0) - 1);
    }
    persist(); render();
  });
  $('habit-list').addEventListener('click', event => {
    const button = event.target.closest('[data-delete-habit]');
    if (!button) return;
    data.habits.splice(Number(button.dataset.deleteHabit), 1);
    persist(); render(); showToast('Habit removed.');
  });

  // Daily task actions
  $('task-form').addEventListener('submit', event => {
    event.preventDefault();
    const input = $('task-input');
    const text = input.value.trim();
    if (!text) { showToast('Please enter a task first.'); input.focus(); return; }
    data.tasks.push({ id: Date.now(), text, date: todayKey, time: $('task-time').value || '09:00', priority: $('task-priority').value, done: false });
    input.value = ''; persist(); render(); showToast('Task added to your day ✧');
  });
  $('task-list').addEventListener('change', event => {
    if (!event.target.matches('[data-task]')) return;
    const task = data.tasks.find(item => String(item.id) === event.target.dataset.task);
    if (!task) return;
    task.done = event.target.checked; persist(); render();
  });
  $('task-list').addEventListener('click', event => {
    const button = event.target.closest('[data-delete-task]');
    if (!button) return;
    data.tasks = data.tasks.filter(task => String(task.id) !== button.dataset.deleteTask);
    persist(); render(); showToast('Task removed.');
  });

  // Weekly planner actions
  $('weekly-form').addEventListener('submit', event => {
    event.preventDefault(); const text=$('weekly-task').value.trim(); const date=$('weekly-date').value;
    if (!text || !date) { showToast('Choose a date and enter a task.'); return; }
    if (date < $('weekly-date').min || date > $('weekly-date').max) { showToast('Choose a date inside the selected week.'); return; }
    data.tasks.push({id:Date.now(),text,date,time:'',priority:$('weekly-priority').value,done:false});
    $('weekly-task').value=''; persist(); render(); showToast('Added to your week ✦');
  });
  $('weekly-list').addEventListener('change', event => {
    if (!event.target.matches('[data-week-task]')) return; const task=data.tasks.find(item=>String(item.id)===event.target.dataset.weekTask);
    if (task) { task.done=event.target.checked; persist(); render(); }
  });
  $('weekly-list').addEventListener('click', event => {
    const button=event.target.closest('[data-week-delete]'); if (!button) return;
    data.tasks=data.tasks.filter(task=>String(task.id)!==button.dataset.weekDelete); persist(); render(); showToast('Weekly task removed.');
  });
  $('week-prev').addEventListener('click',()=>{weekOffset--;renderWeeklyPlanner();});
  $('week-next').addEventListener('click',()=>{weekOffset++;renderWeeklyPlanner();});
  $('week-today').addEventListener('click',()=>{weekOffset=0;renderWeeklyPlanner();});

  // Yearly goal actions
  $('goal-year').value=new Date().getFullYear();
  $('goal-form').addEventListener('submit',event=>{
    event.preventDefault(); const title=$('goal-input').value.trim(); const year=Number($('goal-year').value); const milestone=$('goal-milestone').value.trim();
    if (!title || !Number.isInteger(year) || year<2026 || year>2100) { showToast('Enter a goal and a valid year.'); return; }
    data.goals.push({id:Date.now(),title,year,milestone,done:false}); $('goal-input').value=''; $('goal-milestone').value=''; persist(); render(); showToast('A new goal added. You’ve got this!');
  });
  $('goal-list').addEventListener('change',event=>{
    if (!event.target.matches('[data-goal]')) return; const goal=data.goals.find(item=>String(item.id)===event.target.dataset.goal); if (goal) {goal.done=event.target.checked;persist();render();}
  });
  $('goal-list').addEventListener('click',event=>{
    const button=event.target.closest('[data-goal-delete]'); if (!button) return; data.goals=data.goals.filter(goal=>String(goal.id)!==button.dataset.goalDelete);persist();render();showToast('Goal removed.');
  });

  // Firebase cloud account and safe local-data migration.
  const authScreen = $('auth-screen'), appShell = $('app-shell');
  const cloudStatus = $('cloud-status');
  let auth = null, db = null, migrationBackupCreated = false;
  const plannerDoc = () => db.collection('users').doc(cloudUser.uid).collection('planner').doc('data');
  function setCloudStatus(message, state='') { cloudStatus.textContent = message; cloudStatus.dataset.state = state; }
  function setAuthFeedback(message, error=false) { $('auth-feedback').textContent=message; $('auth-feedback').classList.toggle('error',error); }
  function localDataExists() { return !!localStorage.getItem(STORAGE_KEY); }
  function downloadBackup(snapshot=data, filename=`priorix-backup-${todayKey}.json`) {
    const blob=new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function validatePlannerObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('This backup does not contain a valid planner object.');
    const clean={...cloneDefaults(),...value};
    for (const key of ['habits','tasks','sessions','goals']) if (!Array.isArray(clean[key])) throw new Error(`Invalid backup: ${key} must be a list.`);
    clean.studyByDate=clean.studyByDate && typeof clean.studyByDate==='object' ? clean.studyByDate : {};
    clean.weekly=clean.weekly && typeof clean.weekly==='object' ? clean.weekly : {};
    clean.profile=clean.profile && typeof clean.profile==='object' ? {...defaults.profile,...clean.profile} : {...defaults.profile};
    clean.theme=clean.theme==='dark'?'dark':'light';
    return clean;
  }
  async function loadCloudIntoApp(snapshot) {
    cloudApplying=true;
    try { data=validatePlannerObject(snapshot); localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); render(); cloudReady=true; cloudConflict=false; $('migration-panel').hidden=true; setCloudStatus('Cloud synced','ready'); }
    finally { cloudApplying=false; }
  }
  function scheduleCloudSave() {
    if (!cloudUser || !cloudReady || cloudApplying || cloudConflict) return;
    clearTimeout(cloudSaveTimer); setCloudStatus('Saving…','saving');
    cloudSaveTimer=setTimeout(async()=>{
      try {
        const payload={...data,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),schemaVersion:1};
        const bytes=new TextEncoder().encode(JSON.stringify(data)).length;
        if(bytes>900000) throw new Error('Your planner is approaching Firestore’s 1 MiB document limit. Export a backup and contact support before adding more records.');
        await plannerDoc().set(payload);
        setCloudStatus('Cloud synced','ready');
      } catch(error) { console.error('Cloud save failed:',error); setCloudStatus('Sync error','error'); showToast(`Cloud save failed: ${error.message}`); }
    },700);
  }
  async function chooseCloudData() {
    try {
      const snap=await plannerDoc().get();
      if(!snap.exists) { showToast('No cloud planner data exists yet. Your local data is still safe.'); return; }
      await loadCloudIntoApp(snap.data()); cloudConflict=false;
      if(cloudUnsubscribe) cloudUnsubscribe();
      cloudUnsubscribe=plannerDoc().onSnapshot(s=>{ if(s.exists && !cloudApplying && !cloudConflict){ const remote=s.data(); loadCloudIntoApp(remote).catch(console.error); }},e=>{console.error(e);setCloudStatus('Sync paused','error');});
      showToast('Cloud planner loaded on this device.');
    } catch(error) { showToast(`Could not load cloud data: ${error.message}`); }
  }
  function stableJSON(value) {
    if (Array.isArray(value)) return `[${value.map(stableJSON).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stableJSON(value[key])).join(',')}}`;
    return JSON.stringify(value);
  }
  async function migrateLocalData() {
    if(!cloudUser || !db) return;
    if(!localDataExists()) { showToast('No saved local planner data was found to migrate.'); return; }
    if(!migrationBackupCreated) { showToast('Download a local backup before migrating.'); return; }
    if(!confirm('Migrate your saved browser planner into this empty cloud account? Your browser data will NOT be deleted.')) return;
    try {
      const local=validatePlannerObject(JSON.parse(localStorage.getItem(STORAGE_KEY) || originalLocalSnapshot));
      const bytes=new TextEncoder().encode(JSON.stringify(local)).length;
      if(bytes>900000) throw new Error('The local planner is too large for one Firestore document. Your local data remains untouched.');
      setCloudStatus('Migrating…','saving');
      const ref=plannerDoc();
      await db.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        if(snap.exists) throw new Error('Cloud data already exists. Migration stopped to prevent overwriting it. Choose “Use cloud data instead” or export both backups.');
        tx.set(ref,{...local,schemaVersion:1,createdAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
      });
      const verified=await ref.get();
      if(!verified.exists) throw new Error('The cloud document could not be verified. Your local data remains untouched.');
      const cloudCopy=validatePlannerObject(verified.data());
      const plannerFields=['habits','tasks','sessions','studyByDate','weekly','goals','profile','theme'];
      if(!plannerFields.every(key=>stableJSON(cloudCopy[key])===stableJSON(local[key]))) {
        throw new Error('The cloud copy did not match the local planner after upload. Your local data remains untouched.');
      }
      await loadCloudIntoApp(verified.data()); cloudReady=true; cloudConflict=false;
      localStorage.setItem(`priorix_account_state_${cloudUser.uid}`,'migrated');
      if(cloudUnsubscribe) cloudUnsubscribe();
      cloudUnsubscribe=ref.onSnapshot(s=>{if(s.exists && !cloudApplying && !cloudConflict){const remote=s.data(); loadCloudIntoApp(remote).catch(console.error);}},e=>setCloudStatus('Sync paused','error'));
      setCloudStatus('Migration verified • Cloud synced','ready');
      showToast('Migration verified. Your original browser data is still preserved.');
    } catch(error) { setCloudStatus('Migration not completed','error'); showToast(error.message); }
  }
  async function handleSignedIn(user) {
    cloudUser=user; $('account-email').textContent=user.email || user.uid;
    authScreen.hidden=true; appShell.hidden=false;
    try {
      const snap=await plannerDoc().get();
      if(snap.exists) {
        const accountChoice=localStorage.getItem(`priorix_account_state_${user.uid}`);
        cloudConflict=localDataExists() && !accountChoice;
        if(cloudConflict) {
          $('migration-panel').hidden=false;
          setCloudStatus('Choose local or cloud data','warning');
          $('migration-panel').querySelector('p').textContent='Both this browser and your cloud account contain planner data. Export a backup, then choose which copy to use. Neither copy will be deleted automatically.';
        } else await chooseCloudData();
      } else if(localDataExists()) {
        cloudReady=false; $('migration-panel').hidden=false;
        setCloudStatus('Local data found • Migration available','warning');
      } else {
        const ref=plannerDoc();
        await db.runTransaction(async tx=>{const current=await tx.get(ref); if(!current.exists) tx.set(ref,{...data,schemaVersion:1,createdAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});});
        cloudReady=true;
        if(cloudUnsubscribe) cloudUnsubscribe();
        cloudUnsubscribe=plannerDoc().onSnapshot(s=>{if(s.exists && !cloudApplying && !cloudConflict) loadCloudIntoApp(s.data()).catch(console.error);},e=>setCloudStatus('Sync paused','error'));
        setCloudStatus('Cloud synced','ready');
      }
    } catch(error) { console.error(error); setCloudStatus('Cloud connection error','error'); showToast(`Cloud setup: ${error.message}`); }
    render();
  }
  function handleSignedOut() {
    if(cloudUnsubscribe) cloudUnsubscribe(); cloudUnsubscribe=null; clearTimeout(cloudSaveTimer);
    cloudUser=null; cloudReady=false; cloudConflict=false;
    appShell.hidden=true; authScreen.hidden=false;
    setCloudStatus('Signed out');
  }
  function initFirebase() {
    const config=window.PRIORIX_FIREBASE_CONFIG;
    if(!window.firebase || !config || !config.apiKey || String(config.apiKey).includes('PASTE_')) {
      setAuthFeedback('Firebase is not configured yet. Add your project settings to firebase-config.js, then refresh.',true);
      $('auth-submit').disabled=true; return;
    }
    try {
      if(!firebase.apps.length) firebase.initializeApp(config);
      auth=firebase.auth(); db=firebase.firestore();
      auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(console.warn);
      auth.onAuthStateChanged(user=>user ? handleSignedIn(user) : handleSignedOut());
    } catch(error) { setAuthFeedback(`Firebase initialization failed: ${error.message}`,true); }
  }
  $('auth-form').addEventListener('submit',async event=>{
    event.preventDefault(); if(!auth) return;
    const email=$('auth-email').value.trim(), password=$('auth-password').value;
    $('auth-submit').disabled=true; $('auth-submit').textContent=authMode==='login'?'Signing in…':'Creating account…';
    try {
      if(authMode==='login') await auth.signInWithEmailAndPassword(email,password);
      else await auth.createUserWithEmailAndPassword(email,password);
      setAuthFeedback('Account authenticated successfully.');
    } catch(error) { setAuthFeedback(error.message,true); }
    finally { $('auth-submit').disabled=false; $('auth-submit').textContent=authMode==='login'?'Sign in':'Create account'; }
  });
  $('auth-mode').addEventListener('click',()=>{
    authMode=authMode==='login'?'register':'login';
    $('auth-title').textContent=authMode==='login'?'Welcome back':'Create your account';
    $('auth-submit').textContent=authMode==='login'?'Sign in':'Create account';
    $('auth-password').autocomplete=authMode==='login'?'current-password':'new-password';
    $('auth-mode').textContent=authMode==='login'?'Create account':'Sign in';
    $('auth-switch').firstChild.textContent=authMode==='login'?'New to PRIORIX? ':'Already registered? ';
    setAuthFeedback(authMode==='register'?'Use an email address and a password of at least 6 characters.':'Sign in to continue.');
  });
  $('logout-btn').addEventListener('click',async()=>{if(cloudSaveTimer)clearTimeout(cloudSaveTimer); if(cloudUser && cloudReady){try{await plannerDoc().set({...data,schemaVersion:1,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});}catch(e){showToast('Last cloud save failed. Export a backup before leaving.');return;}} try{await auth.signOut();}catch(e){showToast(e.message);}});
  $('migration-export').addEventListener('click',()=>{downloadBackup(data);migrationBackupCreated=true;showToast('Backup download started. You can now migrate safely.');});
  $('migrate-data').addEventListener('click',migrateLocalData);
  $('use-cloud-data').addEventListener('click',async()=>{
    if(localDataExists() && !migrationBackupCreated) { showToast('Download a backup of your local planner first.'); return; }
    if(!confirm('Use the existing cloud planner on this device? Your local browser copy will be replaced, so keep the downloaded backup if you may need it.')) return;
    await chooseCloudData();
    if(cloudUser && !cloudConflict) localStorage.setItem(`priorix_account_state_${cloudUser.uid}`,'cloud');
  });
  $('import-data').addEventListener('click',()=>$('restore-file').click());
  $('restore-file').addEventListener('change',async event=>{
    const file=event.target.files[0]; if(!file)return;
    try{
      const imported=validatePlannerObject(JSON.parse(await file.text()));
      if(!confirm('Restore this backup over the planner currently open on this device and in your cloud account? First export your current data if you may need it.'))return;
      data=imported; localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); render();
      if(cloudUser && cloudReady){const bytes=new TextEncoder().encode(JSON.stringify(data)).length;if(bytes>900000)throw new Error('Backup exceeds the safe Firestore document size.'); await plannerDoc().set({...data,schemaVersion:1,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});}
      showToast('Backup restored.');
    }catch(error){showToast(`Restore failed: ${error.message}`);} finally{event.target.value='';}
  });
  $('export-data').addEventListener('click',()=>downloadBackup());
  window.addEventListener('online',()=>{ if(cloudUser && cloudReady) scheduleCloudSave(); });

  // Pomodoro timer
  function updateTimerDisplay() {
    $('timer-display').textContent = `${String(Math.floor(timerSeconds / 60)).padStart(2,'0')}:${String(timerSeconds % 60).padStart(2,'0')}`;
  }
  $('timer-start').addEventListener('click', () => {
    if (timerRunning) {
      clearInterval(timerInterval); timerRunning = false;
      $('timer-start').textContent = 'Resume focus';
      return;
    }
    timerRunning = true; $('timer-start').textContent = 'Pause';
    timerInterval = setInterval(() => {
      timerSeconds -= 1; updateTimerDisplay();
      if (timerSeconds <= 0) {
        clearInterval(timerInterval); timerRunning = false;
        data.studyByDate[todayKey] = totalStudySeconds() + 25 * 60;
        data.sessions.push({ subject: 'Focus session', minutes: 25, date: todayKey });
        timerSeconds = 25 * 60; updateTimerDisplay();
        $('timer-start').textContent = 'Start focus';
        persist(); render(); showToast('Focus session complete. You did it! ♡');
      }
    }, 1000);
  });
  $('timer-reset').addEventListener('click', () => {
    clearInterval(timerInterval); timerRunning = false; timerSeconds = 25 * 60;
    updateTimerDisplay(); $('timer-start').textContent = 'Start focus';
    showToast('Timer reset to 25 minutes.');
  });

  // Manually log a completed study session
  $('add-study').addEventListener('click', () => {
    const subjectInput = $('subject-input');
    const subject = subjectInput.value.trim();
    const minutes = Number($('study-minutes').value);
    if (!subject) { showToast('Add a subject first ✎'); subjectInput.focus(); return; }
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) { showToast('Enter study minutes between 1 and 1440.'); $('study-minutes').focus(); return; }
    data.sessions.push({ subject, minutes, date: todayKey });
    data.studyByDate[todayKey] = totalStudySeconds() + minutes * 60;
    subjectInput.value = ''; $('study-minutes').value = '30';
    persist(); render(); showToast('Study session saved. Well done! ♡');
  });

  // Sidebar navigation switches between separate pages (not long scrolling sections).
  function showPage(pageName) {
    const validPages = ['overview', 'habits', 'study', 'schedule', 'weekly', 'calendar', 'yearly', 'progress', 'settings'];
    const page = validPages.includes(pageName) ? pageName : 'overview';
    document.querySelectorAll('.app-page').forEach(view => {
      view.classList.toggle('active', view.dataset.view === page);
    });
    document.querySelectorAll('.nav-link').forEach(link => {
      const selected = link.dataset.page === page;
      link.classList.toggle('active', selected);
      if (selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    history.replaceState(null, '', `#${page}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  document.querySelectorAll('.nav-link[data-page]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      showPage(link.dataset.page);
    });
  });
  window.addEventListener('hashchange', () => showPage(location.hash.slice(1)));
  // Calendar controls and selected-day interaction
  $('calendar-prev').addEventListener('click',()=>{calendarDate.setMonth(calendarDate.getMonth()-1);renderCalendar();});
  $('calendar-next').addEventListener('click',()=>{calendarDate.setMonth(calendarDate.getMonth()+1);renderCalendar();});
  $('calendar-today').addEventListener('click',()=>{calendarDate=new Date();calendarDate.setDate(1);selectedCalendarDate=todayKey;renderCalendar();});
  $('calendar-grid').addEventListener('click',event=>{const cell=event.target.closest('[data-calendar-date]');if(!cell)return;selectedCalendarDate=cell.dataset.calendarDate;renderCalendar();});

  // Profile, theme and backup settings
  $('profile-form').addEventListener('submit',event=>{event.preventDefault();data.profile.name=$('profile-name').value.trim();data.profile.focus=$('profile-focus').value.trim();persist();render();showToast('Your profile has been saved ✦');});
  $('theme-toggle').addEventListener('change',event=>{data.theme=event.target.checked?'dark':'light';persist();applyTheme();showToast(`${data.theme==='dark'?'Dark':'Light'} mode enabled.`);});
  
  $('profile-shortcut').addEventListener('click',()=>showPage('settings'));

  updateTimerDisplay();
  render();
  initFirebase();
  showPage(location.hash.slice(1) || 'overview');
})();
