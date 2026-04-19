// ════════════════════════════════════════════════════
//  ⚙️  Supabase 설정 — supabase_setup.sql 실행 후 입력
// ════════════════════════════════════════════════════
const SUPABASE_URL     = 'https://https://uvkhjulyccytzeilykum.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV2a2hqdWx5Y2N5dHplaWx5a3VtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY0NTQ5NzQsImV4cCI6MjA5MjAzMDk3NH0.AXb-AyKGhmJq_SvEMqFza47qegiTndwXH0ajU40kWiE';
// ════════════════════════════════════════════════════

const OFFLINE = SUPABASE_URL.includes('여기에'); // Supabase 미연결 시 로컬 모드
const sb = OFFLINE ? null : window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ── 앱 상태 ───────────────────────────────────────
let cu        = null;   // 현재 사용자
let curY      = new Date().getFullYear();
let curM      = new Date().getMonth(); // 0-based
let notifOn   = true;

let allMembers   = [];  // app_users 전체
let scheduleData = {};  // { 이름: [날짜배열] }
let notices      = [];
let feedPosts    = [];
let shiftComments = {}; // { 'YYYY-M-D': [comments] }
let commentLikes  = {}; // { commentId: Set(userId) }

// 현재 댓글 모달 대상
let modalDate = null;   // { year, month, day }

// 엑셀 파싱 결과
let parsedSchedule = null;

// ── 초기화 ────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  if (OFFLINE) {
    initOfflineData();
  } else {
    try {
      await sb.from('app_users').select('id').limit(1);
    } catch {
      initOfflineData();
    }
  }
  document.getElementById('loading').style.display = 'none';
  showScreen('login-screen');
});

function initOfflineData() {
  allMembers = [
    { id:1, name:'김동권', phone:'0932', birth:'890726', role:'admin',    status:'approved' },
    { id:2, name:'이미영', phone:'1234', birth:'920314', role:'employee', status:'approved' },
    { id:3, name:'박지훈', phone:'5678', birth:'881120', role:'employee', status:'approved' },
    { id:4, name:'최수연', phone:'9012', birth:'950808', role:'employee', status:'approved' },
    { id:5, name:'홍길동', phone:'0000', birth:'260101', role:'employee', status:'pending'  },
  ];
  scheduleData = {
    '이미영': [2,6,10,14,18,22,26],
    '박지훈': [1,5,9,13,17,21,25],
    '최수연': [4,8,12,16,20,24,28],
  };
  notices = [
    { id:1, title:'5월 근무표 등록 완료', body:'5월 근무표가 등록되었습니다.', created_at:'2025-04-15', is_unread:true },
    { id:2, title:'4월 워크샵 안내', body:'4월 25일(금) 오후 2시 전체 워크샵이 진행됩니다.', created_at:'2025-04-10', is_unread:false },
  ];
  feedPosts = [];
  shiftComments = {};
  commentLikes  = {};
}

// ── 화면/탭 전환 ──────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}
function showReg()   { $('login-card').style.display='none'; $('reg-card').style.display='block'; }
function showLogin() { $('reg-card').style.display='none';   $('login-card').style.display='block'; }

function switchTab(tab, btn) {
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  ['cal','notice','feed','admin'].forEach(t => $('tab-'+t).style.display = t===tab ? 'block' : 'none');
  const titles = { cal:'내 근무표', notice:'공지사항', feed:'소통 피드', admin:'관리자 페이지' };
  $('hdr-title').textContent = titles[tab];
  if (tab === 'feed')  renderFeed();
  if (tab === 'admin') renderAdmin();
}

// ── 로그인 ────────────────────────────────────────
async function doLogin() {
  const name=val('l-name'), phone=val('l-phone'), pw=val('l-pw');
  const errEl=$('l-err'); errEl.style.display='none';
  if (!name||!phone||!pw) return showErr(errEl,'모든 항목을 입력해주세요.');

  let user;
  if (OFFLINE) {
    user = allMembers.find(u=>u.name===name && u.phone===phone && u.birth===pw);
  } else {
    const { data } = await sb.from('app_users').select('*').eq('name',name).eq('phone',phone).eq('birth',pw).maybeSingle();
    user = data;
    if (user) { await loadAll(); }
  }

  if (!user)                      return showErr(errEl,'이름, 연락처, 생년월일을 다시 확인해주세요.');
  if (user.status==='pending')    return showErr(errEl,'관리자 승인 대기 중입니다.');
  if (user.status==='rejected')   return showErr(errEl,'가입이 거절되었습니다. 관리자에게 문의하세요.');

  cu = user;
  $('hdr-avatar').textContent = user.name[0];
  const isAdmin = cu.role==='admin'||cu.role==='superadmin';
  $('btn-admin').style.display = isAdmin ? 'flex' : 'none';

  showScreen('main-screen');
  renderCalendar();
  renderNotices();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
  if ('Notification' in window && Notification.permission==='default') Notification.requestPermission();
}

// ── 회원가입 ──────────────────────────────────────
async function doRegister() {
  const name=val('r-name'), phone=val('r-phone'), pw=val('r-pw');
  const errEl=$('r-err'), okEl=$('r-ok');
  errEl.style.display='none'; okEl.style.display='none';
  if (!name||!phone||!pw)       return showErr(errEl,'모든 항목을 입력해주세요.');
  if (!/^\d{4}$/.test(phone))   return showErr(errEl,'연락처는 숫자 4자리로 입력해주세요.');
  if (!/^\d{6}$/.test(pw))      return showErr(errEl,'생년월일은 숫자 6자리로 입력해주세요.');

  if (OFFLINE) {
    if (allMembers.find(u=>u.name===name&&u.phone===phone)) return showErr(errEl,'이미 가입된 계정입니다.');
    allMembers.push({ id:Date.now(), name, phone, birth:pw, role:'employee', status:'pending' });
  } else {
    const { data:ex } = await sb.from('app_users').select('id').eq('name',name).eq('phone',phone).maybeSingle();
    if (ex) return showErr(errEl,'이미 가입된 계정입니다.');
    const { error } = await sb.from('app_users').insert({ name, phone, birth:pw, role:'employee', status:'pending' });
    if (error) return showErr(errEl,'오류가 발생했습니다. 다시 시도해주세요.');
  }
  okEl.textContent = `'${name}'님의 가입 신청이 완료되었습니다. 관리자 승인 후 로그인 가능합니다.`;
  okEl.style.display='block';
  ['r-name','r-phone','r-pw'].forEach(id=>$(id).value='');
}

function doLogout() {
  cu=null;
  showScreen('login-screen'); showLogin();
  ['l-name','l-phone','l-pw'].forEach(id=>$(id).value='');
  $('l-err').style.display='none';
  switchTab('cal',$('btn-cal'));
}

// ── 캘린더 ────────────────────────────────────────
function changeMonth(d) {
  curM+=d; if(curM>11){curM=0;curY++;} if(curM<0){curM=11;curY--;}
  renderCalendar();
}

function renderCalendar() {
  const DN=['일','월','화','수','목','금','토'];
  const MN=['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
  const fd=new Date(curY,curM,1).getDay();
  const dim=new Date(curY,curM+1,0).getDate();
  const today=new Date();
  const isAdmin=cu.role==='admin'||cu.role==='superadmin';
  const myShifts=isAdmin?[]:(scheduleData[cu.name]||[]);
  $('month-label').textContent=`${curY}년 ${MN[curM]}`;

  let html=DN.map(d=>`<div class="cal-head">${d}</div>`).join('');
  for(let i=0;i<fd;i++) html+=`<div class="cal-cell empty"></div>`;
  for(let d=1;d<=dim;d++){
    const isMy=myShifts.includes(d);
    const isT=today.getFullYear()===curY&&today.getMonth()===curM&&today.getDate()===d;
    const dow=new Date(curY,curM,d).getDay();
    const key=`${curY}-${curM+1}-${d}`;
    const hasCmt=(shiftComments[key]||[]).length>0;
    let cls='cal-cell'+(isMy?' my-shift':'')+(isT?' today':'')+(dow===0?' sun':'')+(dow===6?' sat':'');
    html+=`<div class="${cls}" onclick="openCommentModal(${d})">${d}${hasCmt?'<div class="has-comment"></div>':''}</div>`;
  }
  $('cal-grid').innerHTML=html;

  const listEl=$('shift-list');
  if(isAdmin){ listEl.innerHTML='<p class="empty-state">관리자 계정은 근무 일정이 없습니다.</p>'; return; }
  if(!myShifts.length){ listEl.innerHTML='<h4 style="margin-top:18px">이번 달 근무일</h4><p class="empty-state">등록된 근무일이 없습니다.</p>'; return; }
  const items=myShifts.map(d=>{
    const dow=new Date(curY,curM,d).getDay();
    const key=`${curY}-${curM+1}-${d}`;
    const cmtCnt=(shiftComments[key]||[]).length;
    return `<div class="shift-item" onclick="openCommentModal(${d})">
      <div><div class="shift-date-txt">${MN[curM]} ${d}일</div><div class="shift-day-txt">${DN[dow]}요일</div></div>
      <div style="display:flex;align-items:center;gap:8px">
        ${cmtCnt?`<span style="font-size:11px;color:#e74c3c">${cmtCnt}개 댓글</span>`:''}
        <span class="badge bg-green">근무</span>
      </div>
    </div>`;
  }).join('');
  const swCls='toggle'+(notifOn?' on':'');
  listEl.innerHTML=`<h4>이번 달 내 근무일 (${myShifts.length}일)</h4>${items}
    <div class="notif-row" onclick="toggleNotif()">
      <div class="${swCls}"></div>
      <span>근무일 전날 오전 9시 알림 ${notifOn?'켜짐':'꺼짐'}</span>
    </div>`;
}

function toggleNotif(){ notifOn=!notifOn; renderCalendar(); }

// ── 댓글 모달 ─────────────────────────────────────
function openCommentModal(day) {
  const MN=['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
  const DN=['일','월','화','수','목','금','토'];
  modalDate = { year:curY, month:curM+1, day };
  const dow = new Date(curY,curM,day).getDay();
  $('modal-title').textContent=`${MN[curM]} ${day}일 (${DN[dow]}) 댓글`;
  $('comment-modal').style.display='flex';
  renderComments();
}
function closeCommentModal() { $('comment-modal').style.display='none'; modalDate=null; }
function closeModal(e){ if(e.target===$('comment-modal')) closeCommentModal(); }

function renderComments() {
  if(!modalDate) return;
  const key=`${modalDate.year}-${modalDate.month}-${modalDate.day}`;
  const cmts=shiftComments[key]||[];
  const body=$('modal-body');
  if(!cmts.length){ body.innerHTML='<p class="empty-comment">첫 댓글을 남겨보세요</p>'; return; }
  body.innerHTML=cmts.map(c=>{
    const likes=commentLikes[c.id]||new Set();
    const liked=likes.has(cu.id);
    const isAdmin=cu.role==='admin'||cu.role==='superadmin';
    return `<div class="comment-item" id="cmt-${c.id}">
      <div class="comment-author">${c.author_name}</div>
      <div class="comment-text">${escHtml(c.content)}</div>
      <div class="comment-actions">
        <button class="like-btn${liked?' liked':''}" onclick="toggleLike(${c.id})">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="${liked?'#e74c3c':'none'}"><path d="M6 10.5C6 10.5 1 7.5 1 4a2.5 2.5 0 015 0 2.5 2.5 0 015 0c0 3.5-5 6.5-5 6.5z" stroke="${liked?'#e74c3c':'#bbb'}" stroke-width="1.2"/></svg>
          ${likes.size}
        </button>
        <span class="comment-time">${fmtDate(c.created_at)}</span>
        ${isAdmin ? `<button class="like-btn" onclick="deleteComment(${c.id})" style="color:#e74c3c">삭제</button>` : ''}
      </div>
    </div>`;
  }).join('');
}

async function submitComment() {
  const txt=$('comment-input').value.trim();
  if(!txt||!modalDate) return;
  const key=`${modalDate.year}-${modalDate.month}-${modalDate.day}`;
  const cmt={
    id:Date.now(), author_name:cu.name, user_id:cu.id,
    content:txt, created_at:new Date().toISOString(),
    year:modalDate.year, month:modalDate.month, day:modalDate.day
  };
  if(!OFFLINE){
    const {data}=await sb.from('shift_comments').insert({
      user_id:cu.id, year:modalDate.year, month:modalDate.month, day:modalDate.day, content:txt
    }).select('*').single();
    if(data){ cmt.id=data.id; cmt.created_at=data.created_at; }
  }
  if(!shiftComments[key]) shiftComments[key]=[];
  shiftComments[key].push(cmt);
  if(!commentLikes[cmt.id]) commentLikes[cmt.id]=new Set();
  $('comment-input').value='';
  renderComments();
  renderCalendar();
}

function toggleLike(commentId) {
  if(!commentLikes[commentId]) commentLikes[commentId]=new Set();
  const s=commentLikes[commentId];
  if(s.has(cu.id)) s.delete(cu.id); else s.add(cu.id);
  if(!OFFLINE){
    if(s.has(cu.id)) sb.from('comment_likes').upsert({comment_id:commentId,user_id:cu.id});
    else sb.from('comment_likes').delete().eq('comment_id',commentId).eq('user_id',cu.id);
  }
  renderComments();
}

function deleteComment(commentId) {
  if(!confirm('댓글을 삭제하시겠습니까?')) return;
  const key=`${modalDate.year}-${modalDate.month}-${modalDate.day}`;
  shiftComments[key]=(shiftComments[key]||[]).filter(c=>c.id!==commentId);
  delete commentLikes[commentId];
  if(!OFFLINE) sb.from('shift_comments').delete().eq('id',commentId);
  renderComments(); renderCalendar();
}

// ── 공지 ──────────────────────────────────────────
function renderNotices() {
  const el=$('notice-list');
  if(!notices.length){ el.innerHTML='<p class="empty-state">등록된 공지가 없습니다.</p>'; return; }
  el.innerHTML=notices.map(n=>`
    <div class="notice-card" onclick="toggleNotice(${n.id},this)">
      ${n.is_unread?`<span class="badge bg-blue" style="display:inline-block;margin-bottom:6px">새 공지</span>`:''}
      <div class="n-title" style="${n.is_unread?'font-weight:600':''}">${escHtml(n.title)}</div>
      <div class="n-meta">${fmtDate(n.created_at)}</div>
      <div class="n-body">${escHtml(n.body)}</div>
    </div>`).join('');
}

function toggleNotice(id,el){
  el.classList.toggle('open');
  const n=notices.find(x=>x.id===id); if(n) n.is_unread=false;
  el.querySelector('.badge')?.remove();
  el.querySelector('.n-title').style.fontWeight='';
  if(!OFFLINE) sb.from('notice_reads').upsert({notice_id:id,user_id:cu.id});
}

// ── 피드(소통) ────────────────────────────────────
async function submitFeed() {
  const txt=$('feed-input').value.trim();
  const errEl=$('feed-err'), okEl=$('feed-ok');
  errEl.style.display='none'; okEl.style.display='none';
  if(!txt) return showErr(errEl,'내용을 입력해주세요.');
  const post={
    id:Date.now(), user_id:cu.id, author_name:cu.name,
    content:txt, is_private:true, admin_reply:null,
    created_at:new Date().toISOString()
  };
  if(!OFFLINE){
    const {data}=await sb.from('feed_posts').insert({user_id:cu.id,content:txt,is_private:true}).select('*').single();
    if(data){ post.id=data.id; post.created_at=data.created_at; }
  }
  feedPosts.unshift(post);
  $('feed-input').value='';
  okEl.textContent='전송되었습니다. 관리자가 확인 후 답변드립니다.'; okEl.style.display='block';
  setTimeout(()=>okEl.style.display='none',3000);
  renderFeed();
}

function renderFeed() {
  const myPosts=feedPosts.filter(p=>p.user_id===cu.id||(cu.role==='admin'||cu.role==='superadmin'));
  const el=$('feed-list');
  if(!myPosts.length){ el.innerHTML='<p class="empty-state">전송된 피드가 없습니다.</p>'; return; }
  const isAdmin=cu.role==='admin'||cu.role==='superadmin';
  el.innerHTML=myPosts.map(p=>`
    <div class="feed-card">
      <div class="feed-author">${p.author_name||cu.name}</div>
      <div class="feed-content">${escHtml(p.content)}</div>
      <div class="feed-time">${fmtDate(p.created_at)}</div>
      ${p.admin_reply?`<div class="feed-reply"><div class="feed-reply-label">관리자 답변</div>${escHtml(p.admin_reply)}</div>`:''}
      ${isAdmin&&!p.admin_reply?`<div class="reply-form">
        <input id="reply-${p.id}" placeholder="답변 입력...">
        <button onclick="sendReply(${p.id})">답변</button>
      </div>`:''}
    </div>`).join('');
}

async function sendReply(postId) {
  const txt=$(`reply-${postId}`)?.value.trim();
  if(!txt) return;
  const p=feedPosts.find(x=>x.id===postId); if(!p) return;
  p.admin_reply=txt; p.replied_at=new Date().toISOString();
  if(!OFFLINE) await sb.from('feed_posts').update({admin_reply:txt,replied_at:p.replied_at}).eq('id',postId);
  renderFeed();
}

// ── 관리자 ────────────────────────────────────────
function renderAdmin() {
  renderPending(); renderMembers(); buildSchedForm(); renderAdminFeed(); renderAdminComments();
}

function renderPending() {
  const pending=allMembers.filter(u=>u.status==='pending');
  $('pending-badge').innerHTML=pending.length?`<span class="pending-dot">${pending.length}</span>`:'';
  const el=$('pending-list');
  if(!pending.length){ el.innerHTML='<p class="empty-state">대기 중인 신청이 없습니다.</p>'; return; }
  el.innerHTML=pending.map(u=>`
    <div class="member-row">
      <div><div class="m-name">${u.name}</div><div class="m-sub">연락처 뒷자리: ${u.phone} · 가입 대기</div></div>
      <div class="m-actions">
        <button class="act-btn approve" onclick="approveUser(${u.id})">승인</button>
        <button class="act-btn reject"  onclick="rejectUser(${u.id})">거절</button>
      </div>
    </div>`).join('');
}

function renderMembers() {
  const approved=allMembers.filter(u=>u.status==='approved');
  const el=$('member-list');
  if(!approved.length){ el.innerHTML='<p class="empty-state">승인된 회원이 없습니다.</p>'; return; }
  el.innerHTML=approved.map(u=>{
    const badge=u.role==='superadmin'?'<span class="badge bg-red">최고관리자</span>':
                u.role==='admin'?'<span class="badge bg-blue">관리자</span>':
                                 '<span class="badge bg-gray">직원</span>';
    const isMe=u.id===cu.id;
    let actions='';
    if(!isMe){
      if(u.role==='employee')   actions+=`<button class="act-btn promote" onclick="changeRole(${u.id},'admin')">관리자 지정</button>`;
      if(u.role==='admin')      actions+=`<button class="act-btn demote"  onclick="changeRole(${u.id},'employee')">직원으로 변경</button>`;
      if(u.role!=='superadmin') actions+=`<button class="act-btn remove"  onclick="removeUser(${u.id})">삭제</button>`;
    } else actions='<span style="font-size:11px;color:#bbb">나</span>';
    return `<div class="member-row">
      <div><div class="m-name">${u.name} ${badge}</div><div class="m-sub">연락처 뒷자리: ${u.phone}</div></div>
      <div class="m-actions">${actions}</div>
    </div>`;
  }).join('');
}

async function approveUser(id) {
  updateLocalMember(id,{status:'approved'});
  if(!OFFLINE) await sb.from('app_users').update({status:'approved'}).eq('id',id);
}
async function rejectUser(id) {
  updateLocalMember(id,{status:'rejected'});
  if(!OFFLINE) await sb.from('app_users').update({status:'rejected'}).eq('id',id);
}
async function changeRole(id,role) {
  updateLocalMember(id,{role});
  if(!OFFLINE) await sb.from('app_users').update({role}).eq('id',id);
}
async function removeUser(id) {
  if(!confirm('정말 삭제하시겠습니까?')) return;
  const u=allMembers.find(x=>x.id===id);
  if(u) delete scheduleData[u.name];
  allMembers=allMembers.filter(x=>x.id!==id);
  if(!OFFLINE) await sb.from('app_users').delete().eq('id',id);
  renderPending(); renderMembers(); buildSchedForm();
}

function updateLocalMember(id,patch) {
  const u=allMembers.find(x=>x.id===id); if(!u) return;
  Object.assign(u,patch);
  if(patch.status==='approved'&&!scheduleData[u.name]) scheduleData[u.name]=[];
  renderPending(); renderMembers(); buildSchedForm();
}

function renderAdminFeed() {
  const el=$('admin-feed-list');
  if(!feedPosts.length){ el.innerHTML='<p class="empty-state">전송된 피드가 없습니다.</p>'; return; }
  el.innerHTML=feedPosts.map(p=>`
    <div class="feed-card">
      <div class="feed-author">${p.author_name||'직원'}</div>
      <div class="feed-content">${escHtml(p.content)}</div>
      <div class="feed-time">${fmtDate(p.created_at)}</div>
      ${p.admin_reply?`<div class="feed-reply"><div class="feed-reply-label">답변 완료</div>${escHtml(p.admin_reply)}</div>`:
      `<div class="reply-form"><input id="areply-${p.id}" placeholder="답변 입력..."><button onclick="sendReply(${p.id})">답변</button></div>`}
    </div>`).join('');
}

function renderAdminComments() {
  const el=$('admin-comments');
  const all=Object.entries(shiftComments).flatMap(([key,cmts])=>cmts.map(c=>({...c,key})));
  if(!all.length){ el.innerHTML='<p class="empty-state">등록된 댓글이 없습니다.</p>'; return; }
  all.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
  el.innerHTML=all.map(c=>`
    <div class="comment-item">
      <div style="font-size:11px;color:#aaa;margin-bottom:3px">${c.key.replace(/-/g,'/')} 근무표</div>
      <div class="comment-author">${c.author_name}</div>
      <div class="comment-text">${escHtml(c.content)}</div>
      <div style="display:flex;align-items:center;gap:10px;margin-top:4px">
        <span class="comment-time">${fmtDate(c.created_at)}</span>
        <button class="like-btn" onclick="deleteCommentAdmin('${c.key}',${c.id})" style="color:#e74c3c">삭제</button>
      </div>
    </div>`).join('');
}

function deleteCommentAdmin(key,commentId) {
  if(!confirm('댓글을 삭제하시겠습니까?')) return;
  shiftComments[key]=(shiftComments[key]||[]).filter(c=>c.id!==commentId);
  if(!OFFLINE) sb.from('shift_comments').delete().eq('id',commentId);
  renderAdminComments(); renderCalendar();
}

// ── 엑셀 업로드 ───────────────────────────────────
function dragOver(e)  { e.preventDefault(); $('upload-zone').classList.add('drag'); }
function dragLeave()  { $('upload-zone').classList.remove('drag'); }
function dropFile(e)  { e.preventDefault(); $('upload-zone').classList.remove('drag'); parseExcelFile(e.dataTransfer.files[0]); }

function handleExcelFile(input) {
  const file=input.files[0]; if(!file) return;
  parseExcelFile(file);
  input.value=''; // 같은 파일 재선택 허용
}

function parseExcelFile(file) {
  if(!file) return;
  const reader=new FileReader();
  reader.onload=e=>{
    try {
      const wb=XLSX.read(new Uint8Array(e.target.result),{type:'array'});
      const ws=wb.Sheets[wb.SheetNames[0]];
      const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:''});
      processExcelRows(rows, file.name);
    } catch(err) {
      showExcelErr('파일을 읽는 중 오류가 발생했습니다: '+err.message);
    }
  };
  reader.readAsArrayBuffer(file);
}

/*
 * 엑셀 형식 자동 감지 — 두 가지 레이아웃을 지원합니다.
 *
 * [형식 A] 이름이 행(Row)에, 날짜가 열(Column)에
 *   | 이름  | 1 | 2 | 3 | ... | 31 |
 *   | 김동권| O |   | O | ... |    |
 *
 * [형식 B] 날짜가 행(Row)에, 이름이 열(Column)에
 *   | 날짜 | 김동권 | 이미영 | ...
 *   |  1   |   O    |        | ...
 *   |  2   |        |   O    | ...
 */
function processExcelRows(rows, fileName) {
  if(!rows||rows.length<2){ showExcelErr('데이터가 없거나 형식이 맞지 않습니다.'); return; }

  const employeeNames=allMembers.filter(u=>u.status==='approved'&&u.role==='employee').map(u=>u.name);
  let detected=null;
  let result={};   // { 이름: [날짜배열] }
  let year=curY, month=curM+1;

  // 헤더 행 분석
  const header=rows[0].map(c=>String(c).trim());

  // 연/월 감지 시도 (파일명 또는 셀에서)
  const ymMatch = fileName.match(/(\d{4})[^\d]?(\d{1,2})/);
  if(ymMatch){ year=parseInt(ymMatch[1]); month=parseInt(ymMatch[2]); }
  // 셀에서도 시도
  rows.slice(0,3).forEach(row=>row.forEach(cell=>{
    const m=String(cell).match(/(\d{4})년?\s*(\d{1,2})월/);
    if(m){ year=parseInt(m[1]); month=parseInt(m[2]); }
  }));

  // 형식 A 감지: 헤더에 숫자(날짜)가 많은 경우
  const numericHeaderCount=header.filter(h=>/^\d{1,2}$/.test(h)&&parseInt(h)>=1&&parseInt(h)<=31).length;

  if(numericHeaderCount>=5) {
    // 형식 A 처리
    detected='A';
    const dateCols=[];
    header.forEach((h,i)=>{ if(/^\d{1,2}$/.test(h)&&parseInt(h)>=1&&parseInt(h)<=31) dateCols.push({col:i,day:parseInt(h)}); });
    let nameCol=header.findIndex(h=>['이름','성명','직원','name'].includes(h.toLowerCase()));
    if(nameCol<0) nameCol=0;

    rows.slice(1).forEach(row=>{
      const name=String(row[nameCol]||'').trim();
      if(!name||!employeeNames.includes(name)) return;
      const days=[];
      dateCols.forEach(({col,day})=>{
        const v=String(row[col]||'').trim();
        if(v&&v!=='0'&&v.toLowerCase()!=='x'&&v!=='') days.push(day);
      });
      result[name]=days;
    });
  } else {
    // 형식 B 처리: 날짜가 행에
    detected='B';
    const nameCols=[];
    header.forEach((h,i)=>{ if(employeeNames.includes(h.trim())) nameCols.push({col:i,name:h.trim()}); });
    let dateCol=header.findIndex(h=>['날짜','일','date'].includes(h.toLowerCase()));
    if(dateCol<0) dateCol=0;

    if(!nameCols.length){
      // 이름 행이 첫 번째 열에 있는 경우 재시도 (이름이 Row에)
      const firstCol=rows.map(r=>String(r[0]||'').trim());
      firstCol.forEach((name,ri)=>{
        if(!employeeNames.includes(name)) return;
        const days=[];
        rows[ri].forEach((cell,ci)=>{
          if(ci===0) return;
          const day=parseInt(header[ci]);
          if(day>=1&&day<=31&&String(cell).trim()&&String(cell).trim()!=='0') days.push(day);
        });
        result[name]=days;
      });
    } else {
      nameCols.forEach(({name})=>result[name]=[]);
      rows.slice(1).forEach(row=>{
        const dayVal=parseInt(String(row[dateCol]||'').trim());
        if(isNaN(dayVal)||dayVal<1||dayVal>31) return;
        nameCols.forEach(({col,name})=>{
          const v=String(row[col]||'').trim();
          if(v&&v!=='0'&&v.toLowerCase()!=='x') result[name].push(dayVal);
        });
      });
    }
  }

  // 결과 검증
  const matched=Object.keys(result).filter(n=>employeeNames.includes(n));
  if(!matched.length){ showExcelErr('등록된 직원 이름과 일치하는 데이터가 없습니다.\n직원 이름이 정확히 입력되어 있는지 확인해주세요.'); return; }

  parsedSchedule={ year, month, data:result };
  showExcelPreview(rows, result, year, month, detected, matched);
}

function showExcelPreview(rows, result, year, month, detected, matched) {
  $('upload-zone').style.display='none';
  $('excel-preview').style.display='block';
  $('excel-info').textContent=`감지된 형식: ${detected}형식 · ${year}년 ${month}월 · 매칭된 직원: ${matched.length}명`;
  $('parse-summary').innerHTML=matched.map(name=>`<b>${name}</b>: ${(result[name]||[]).join(', ')||'(없음)'}`).join(' &nbsp;|&nbsp; ');

  // 미리보기 테이블 (이름×날짜 격자)
  const dim=new Date(year,month,0).getDate();
  let thead='<tr><th>이름</th>';
  for(let d=1;d<=dim;d++) thead+=`<th>${d}</th>`;
  thead+='</tr>';

  let tbody=matched.map(name=>{
    const days=new Set(result[name]||[]);
    let row=`<tr><td style="font-weight:600;text-align:left;padding-left:8px">${name}</td>`;
    for(let d=1;d<=dim;d++) row+=`<td class="${days.has(d)?'highlight':''}">${days.has(d)?'●':''}</td>`;
    row+='</tr>';
    return row;
  }).join('');

  $('preview-table').innerHTML=`<thead>${thead}</thead><tbody>${tbody}</tbody>`;
}

function showExcelErr(msg) {
  clearExcel();
  const t=$('excel-err-toast'); t.textContent=msg; t.style.display='block';
  setTimeout(()=>t.style.display='none',5000);
}

function clearExcel() {
  parsedSchedule=null;
  $('upload-zone').style.display='block';
  $('excel-preview').style.display='none';
  $('excel-err-toast').style.display='none';
}

async function applyExcelSchedule() {
  if(!parsedSchedule) return;
  const { year, month, data } = parsedSchedule;
  Object.assign(scheduleData, data);

  if(!OFFLINE){
    const emps=allMembers.filter(u=>u.status==='approved'&&u.role==='employee'&&data[u.name]!==undefined);
    for(const u of emps){
      await sb.from('schedules').upsert(
        { user_id:u.id, year, month, work_days:JSON.stringify(data[u.name]||[]) },
        { onConflict:'user_id,year,month' }
      );
    }
  }

  curY=year; curM=month-1;
  clearExcel();
  renderCalendar();
  buildSchedForm();
  const t=$('excel-toast'); t.style.display='block'; setTimeout(()=>t.style.display='none',3000);
}

// ── 수동 근무표 입력 ─────────────────────────────
function buildSchedForm() {
  const emps=allMembers.filter(u=>u.status==='approved'&&u.role==='employee');
  const el=$('sched-form');
  if(!emps.length){ el.innerHTML='<p class="empty-state">등록된 직원이 없습니다.</p>'; return; }
  el.innerHTML=emps.map(u=>`
    <div class="sched-row">
      <span class="sched-name">${u.name}</span>
      <input class="a-input" id="sc-${u.id}" value="${(scheduleData[u.name]||[]).join(', ')}" placeholder="예: 1, 5, 10, 15" style="margin-bottom:0">
    </div>`).join('');
}

async function saveScheduleManual() {
  const emps=allMembers.filter(u=>u.status==='approved'&&u.role==='employee');
  emps.forEach(u=>{
    const inp=$('sc-'+u.id);
    if(inp) scheduleData[u.name]=inp.value.split(',').map(s=>parseInt(s.trim())).filter(n=>!isNaN(n));
  });
  if(!OFFLINE){
    for(const u of emps){
      await sb.from('schedules').upsert(
        { user_id:u.id, year:curY, month:curM+1, work_days:JSON.stringify(scheduleData[u.name]||[]) },
        { onConflict:'user_id,year,month' }
      );
    }
  }
  toast('sched-toast'); renderCalendar();
}

// ── 공지 등록 ─────────────────────────────────────
async function postNotice() {
  const title=val('n-title'), body=val('n-body'); if(!title||!body) return;
  const n={ id:Date.now(), title, body, created_at:new Date().toISOString(), is_unread:true };
  if(!OFFLINE){
    const {data}=await sb.from('notices').insert({title,body,created_by:cu.id}).select('*').single();
    if(data){ n.id=data.id; n.created_at=data.created_at; }
  }
  notices.unshift(n);
  $('n-title').value=''; $('n-body').value='';
  toast('notice-toast'); renderNotices();
}

// ── Supabase 전체 로드 ───────────────────────────
async function loadAll() {
  const [uRes,sRes,nRes,fRes,cRes]=await Promise.all([
    sb.from('app_users').select('*'),
    sb.from('schedules').select('*, app_users(name)').eq('year',curY).eq('month',curM+1),
    sb.from('notices').select('*').order('created_at',{ascending:false}),
    sb.from('feed_posts').select('*, app_users(name)').order('created_at',{ascending:false}),
    sb.from('shift_comments').select('*, app_users(name)').eq('year',curY).eq('month',curM+1),
  ]);
  allMembers=(uRes.data||[]);
  (sRes.data||[]).forEach(row=>{ if(row.app_users?.name) scheduleData[row.app_users.name]=JSON.parse(row.work_days||'[]'); });
  notices=(nRes.data||[]).map(n=>({...n,is_unread:true}));
  feedPosts=(fRes.data||[]).map(p=>({...p,author_name:p.app_users?.name}));
  shiftComments={};
  (cRes.data||[]).forEach(c=>{
    const key=`${c.year}-${c.month}-${c.day}`;
    if(!shiftComments[key]) shiftComments[key]=[];
    shiftComments[key].push({...c,author_name:c.app_users?.name});
  });
}

// ── 유틸 ──────────────────────────────────────────
function $(id)  { return document.getElementById(id); }
function val(id){ return ($(id)?.value||'').trim(); }
function showErr(el,msg){ el.textContent=msg; el.style.display='block'; }
function toast(id){ const e=$(id); e.style.display='block'; setTimeout(()=>e.style.display='none',3000); }
function escHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function fmtDate(s){ if(!s) return ''; const d=new Date(s); return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`; }
