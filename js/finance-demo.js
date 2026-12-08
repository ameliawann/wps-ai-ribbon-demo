(() => {
  'use strict';
  const tasks = [
    {sidebar:['按规则分类数据，完成明细表的归集','按账龄区间对应收明细逐笔归类，优先沿用已有账龄口径。汇总各区间未收余额，标记无法确定的分类。'],chip:'分类汇总',menu:'将所选明细分类汇总',local:'按适用的账龄口径归类所选应收明细，汇总各类未收余额。'},
    {sidebar:['识别异常记录，标记定位出来','检查应收明细中的异常记录，结合账龄风险规则及关联发票追查。生成异常明细和原因清单，标记未能查证的记录。'],chip:'异常核查',menu:'查找所选明细中的异常及原因',local:'检查所选明细中的异常记录，并追查关联单据及原因。'},
    {sidebar:['核对数据勾稽关系，列出不平项','按含税应收额减累计回款等于未收余额的关系，逐笔核对应收明细。生成校验结果和不符项清单。'],chip:'勾稽校验',menu:'校验所选数据的勾稽关系',local:'按适用勾稽关系核对所选数据及关联数据，列出不符项。'},
    {sidebar:['找出哪些维度导致了业务数据的异常','按销售区域汇总并对比未收余额。找出差异较大的分组，量化其影响。'],chip:'差异归因',menu:'分析所选数据的差异原因',local:'分析所选数据的差异，拆解主要贡献项和原因。'}
  ];
  const cues = ['按合同到期日计算账龄','超过90天标记为高风险','单独输出高风险款项明细表','改成超过120天才算高风险','将关联方欠款单独统计','排除已经核销的款项','按客户维度重新生成分析结果','保存本次业务规则，下次直接复用','以后还需要输出催收建议','按上述要求重新生成报告','更新技能中的业务规则'];
  const defaults = {basis:'开票日期', threshold:180, detail:false, related:false, exclude:false, advice:false};
  const standard = '应收账龄分析';
  const key = 'wps-ai-ribbon.january.receivables.v1';
  const skills = () => JSON.parse(localStorage.getItem(key) || '[]').map(skill=>{
    const legacy=skill.name.match(/^应收账龄分析 · 个人口径(?: (\d+))?$/);
    return legacy?{...skill,name:legacy[1]?standard+'（'+legacy[1]+'）':standard}:skill;
  });
  const bookOf = tab => FinanceBooks.find(tab.name);
  const amount = FinanceBooks.money;
  const button = (label, action, cls='') => {
    const node = document.createElement('button');
    node.type = 'button'; node.className = cls; node.textContent = label; node.onclick = action;
    return node;
  };
  function fill(tab, value) {
    if (!Agent.isOpen()) Agent.toggle();
    Agent.fillEtSuggestion(tab.id, value);
  }
  const describe = rules => [`按${rules.basis}计算账龄`,`超过 ${rules.threshold} 天为高风险`,
    rules.detail && '单列高风险明细',rules.related && '单列关联方',rules.exclude && '排除已核销款项',rules.advice && '输出催收建议'].filter(Boolean).join('；');
  const stateFor = session => session.financeState ||= {turn:0,rules:{...defaults},baseline:{...defaults},lastPrompt:-9,ignored:0,signature:'',target:null};
  function ready(tab) {
    tab.finReadyAt ??= Date.now()+950;
    return Math.max(0,tab.finReadyAt-Date.now());
  }
  function welcome(node, session) {
    const tab = App.tabs.find(item => item.id===session.tabId);
    node.className='ag-welcome fin-home';
    node.innerHTML='<div class="fin-greeting">'+icon('lingxi_logo_m',48)+'<h3>从数字中洞察</h3></div><div class="fin-recs"><div class="ag-try">为你推荐</div></div>';
    const list = node.lastChild;
    function render() {
      list.querySelectorAll('button,i').forEach(child => child.remove());
      for (const {sidebar:[label,prompt]} of tasks) list.append(button('✧　'+label,()=>fill(tab,prompt),'fin-pill'));
    }
    const delay = ready(tab);
    if (delay) {
      tasks.forEach(()=>list.append(document.createElement('i')));
      setTimeout(render,delay);
    } else render();
  }
  function analyze(tab,rules,request) {
    const source=FinanceBooks.records(tab);
    const selected=request.match(/选区：应收明细![A-Z]+(\d+)(?::[A-Z]+(\d+))?/);
    const data=selected?source.slice(Math.max(0,Number(selected[1])-2),Math.max(0,Number(selected[2]||selected[1])-1)):source;
    const open=data.filter(row=>row.balance>0);
    const age=row=>Math.floor((Date.parse(row.cutoff)-Date.parse(rules.basis==='合同到期日'?row.due:row.issued))/86400000);
    const total=rows=>rows.reduce((sum,row)=>sum+Math.round(row.balance*100),0)/100;
    const buckets=['未到期','0–30 天','31–60 天','61–90 天','91–180 天','180 天以上'].map(label=>({label,sum:0}));
    const clients=new Map();
    open.forEach(row=>{
      const days=age(row);
      buckets[days<0?0:days<=30?1:days<=60?2:days<=90?3:days<=180?4:5].sum+=row.balance;
      clients.set(row.client,(clients.get(row.client)||0)+row.balance);
    });
    const risks=open.filter(row=>age(row)>rules.threshold).sort((left,right)=>right.balance-left.balance);
    const ranking=[...clients].sort((left,right)=>right[1]-left[1]);
    const result=[`截至 ${bookOf(tab).cutoff}，${open.length} 笔未结清，未收余额合计 ¥${amount(total(open))}。`,
      '账龄口径 · '+rules.basis,buckets.filter(bucket=>bucket.sum).map(bucket=>bucket.label+'　¥'+amount(bucket.sum)).join('\n'),
      `高风险（超过 ${rules.threshold} 天）共 ${risks.length} 笔，余额 ¥${amount(total(risks))}。`];
    if (/客户|最多/.test(request)) result.push('欠款余额前三位\n'+ranking.slice(0,3).map(([name,sum])=>name+'　¥'+amount(sum)).join('\n'));
    if (rules.related) result.push('其中关联方欠款 ¥'+amount(total(open.filter(row=>row.related)))+'。');
    if (rules.exclude) result.push('已排除 '+(data.length-open.length)+' 笔已核销款项。');
    if (rules.advice && risks.length) result.push('优先联系 '+risks[0].client+' 核实未收款，并确认预计付款日。');
    if (/核对|勾稽/.test(request)) {
      const unbalanced=data.filter(row=>Math.round(row.gross*100)-Math.round(row.paid*100)!==Math.round(row.balance*100));
      result.unshift('按「应收额 − 累计回款 = 未收余额」逐笔核对 '+data.length+' 笔，不平项 '+unbalanced.length+' 笔。'+unbalanced.map(row=>'\n'+row.invoice+'　差额 ¥'+amount(row.gross-row.paid-row.balance)).join(''));
    }
    if (/销售区域|拆解主要贡献/.test(request)) {
      const regions=new Map();
      open.forEach(row=>regions.set(row.region,(regions.get(row.region)||0)+row.balance));
      result.unshift('分区域未收余额\n'+[...regions].sort((left,right)=>right[1]-left[1]).map(([name,balance])=>name+'　¥'+amount(balance)+'　'+(balance/total(open)*100).toFixed(1)+'%').join('\n'));
    }
    return {content:result.join('\n\n'), count:data.length,buckets,total:total(open),rows:rules.detail||/优先跟进|异常记录/.test(request)?risks.map(row=>[row.invoice,row.client,age(row),amount(row.balance)]):null};
  }
  function reply(session,tab,request) {
    const state=stateFor(session), saved=skills();
    const result=(content,extra={})=>({content,...extra});
    const use=skill=>{
      state.target=skill?.name||null; state.rules={...(skill?.rules||defaults)}; state.baseline={...state.rules};
    };
    const confirmation=(choices,content)=>result(content,{choices});
    if (state.pending) {
      const pending=state.pending;
      if (request==='取消' || request==='仅本次使用') {state.pending=null;return result(request==='取消'?'已取消本次选择。':'本轮报告沿用本次口径，个人技能保留原有规则。');}
      if (!pending.choices.includes(request)) return confirmation([...pending.choices,'取消'],'请选择本次要使用的业务口径。');
      state.pending=null;
      if (pending.kind==='use') {
        use(saved.find(item=>item.name===request)); state.started=true;
        request=tasks[0].sidebar[1];
      } else {
        const existing=saved.find(item=>request==='更新「'+item.name+'」');
        let name=existing?.name || standard;
        if (!existing) {
          let version=2;
          while(saved.some(item=>item.name===name)) name=standard+'（'+version+++'）';
        }
        const changes=Object.keys(defaults).filter(field=>state.rules[field] !== (existing?.rules||defaults)[field]);
        const labels={basis:'账龄起算',threshold:'风险天数',detail:'高风险明细',related:'关联方单列',exclude:'排除已核销',advice:'催收建议'};
        const value=input=>typeof input==='boolean'?(input?'启用':'关闭'):String(input);
        const delta=changes.map(field=>labels[field]+'：'+value((existing?.rules||defaults)[field])+' → '+value(state.rules[field])).join('\n');
        const skill={name,rules:{...state.rules}};
        localStorage.setItem(key,JSON.stringify([...saved.filter(item=>item.name!==name),skill]));
        use(skill);state.ignored=0;state.signature='';
        return result((existing?'已更新':'已创建')+'个人技能。\n\n'+delta+'\n\n适用于本企业应收款项台账。下次打开同类工作簿，可从推荐任务或「我的技能」调用。',{link:skill});
      }
    }
    if (/拒绝|不要再提示/.test(request)) {state.refused=true;return result('本次对话已关闭保存提醒。');}
    if (/保存|更新技能|另存/.test(request) && !/已保存/.test(request)) {
      if (!state.started || JSON.stringify(state.rules)===JSON.stringify(state.baseline)) return result('当前业务口径已同步。执行新的业务规则后，可以继续保存。');
      const choices=[...(state.target?saved.filter(item=>item.name===state.target):saved).map(item=>'更新「'+item.name+'」'),saved.length?'另存为新技能':'确认创建个人技能'];
      state.pending={kind:'save',choices};
      const previous=saved.find(item=>item.name===state.target)||(saved.length===1?saved[0]:null);
      const conflict=previous && previous.rules.threshold!==state.rules.threshold
        ? '原技能以超过 '+previous.rules.threshold+' 天为高风险，本次采用 '+state.rules.threshold+' 天。是否长期替换原标准？如果属于另一套业务口径，可以另存。'
        : '请确认这些变更适用于原业务口径，还是另存一套口径。';
      return confirmation([...choices,'仅本次使用','取消'],(saved.length?conflict:'请确认将以下口径用于本企业后续的应收账龄分析。')+'\n\n'+describe(state.rules));
    }
    let prefix='';
    if (!state.started || state.explicit !== undefined) {
      if (state.explicit===undefined && saved.length>1) {
        const choices=[...saved.map(item=>item.name),'系统标准口径'];
        state.pending={kind:'use',choices};return confirmation([...choices,'取消'],'有多套应收账龄口径，请选择本次使用的技能。');
      }
      use(state.explicit===undefined?saved[0]:saved.find(item=>item.name===state.explicit));
      delete state.explicit;state.started=true;
      prefix=state.target?'已调用个人技能「'+state.target+'」，沿用'+describe(state.rules)+'。':'已调用系统技能「应收账龄分析」。';
    } else if (state.turn===0 && state.target) prefix='已调用个人技能「'+state.target+'」。';
    state.turn++;
    if (/合同到期日/.test(request)) state.rules.basis='合同到期日';
    if (/开票日/.test(request)) state.rules.basis='开票日期';
    const threshold=request.match(/(?:超过|改为|改成)\s*(\d+)\s*天/);
    if (threshold) state.rules.threshold=Number(threshold[1]);
    if (/高风险.*明细表/.test(request)) state.rules.detail=true;
    if (/关联方.*单独/.test(request)) state.rules.related=true;
    if (/排除.*核销/.test(request)) state.rules.exclude=true;
    if (/输出催收建议/.test(request)) state.rules.advice=true;
    if (/撤销|不要按刚才/.test(request)) state.rules.threshold=state.baseline.threshold;
    const report=analyze(tab,state.rules,request);
    tab.finReportRules={...state.rules};
    if(App.activeId===tab.id) tab.drawFinanceSummary?.();
    if(prefix) report.content=prefix+'\n\n'+report.content;
    const signature=JSON.stringify(state.rules);
    const prompt=!state.refused && state.turn>=2 && signature!==JSON.stringify(state.baseline) && signature!==state.signature && state.turn-state.lastPrompt>(state.ignored>=2?3:1);
    if(prompt){state.lastPrompt=state.turn;state.signature=signature;state.ignored++;}
    report.follow=[prompt?(state.target?cues[10]:cues[7]):'哪个客户欠款最多？','按客户维度重新生成分析结果','列出优先跟进的发票'];
    return report;
  }
  function details(skill) {
    const dialog=document.createElement('dialog'); dialog.className='fin-dialog';
    const heading=document.createElement('h3');heading.textContent=skill.name;
    const body=document.createElement('p');body.textContent=describe(skill.rules);
    dialog.append(heading,'来源 · 系统技能「应收账龄分析」',body,'适用范围 · 本企业应收款项台账',button('关闭',()=>dialog.close()));
    document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
  }
  function actions(box,session,msg) {
    const data=msg.finance, tab=App.tabs.find(item=>item.id===session.tabId);
    if(data.link)box.append(button(data.link.name,()=>details(data.link),'fin-link'));
    if(data.rows?.length){
      const section=document.createElement('details'), summary=document.createElement('summary');
      summary.textContent='查看高风险明细（'+data.rows.length+' 笔）';section.append(summary);
      const table=document.createElement('table');
      for(const row of [['发票','客户','天数','余额'],...data.rows]){const line=table.insertRow();for(const cell of row)line.insertCell().textContent=cell;}
      section.append(table);section.className='fin-detail';box.append(section);
    }
    for(const label of data.follow||[]) box.append(button(label,()=>{
      if (session.processing || session.clarification) return;
      Agent.sendText(tab.id,label);
    },'fin-follow'+(/保存|更新技能/.test(label)?' fin-save':'')));
  }
  let menu;
  function dismiss(){menu?.remove();menu=null;}
  document.addEventListener('pointerdown',event=>{if(menu&&!menu.contains(event.target))dismiss();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')dismiss();});
  const menuGroups = [
    [['删除(D)','','›'],['插入(I)','insert','›']],
    [['清除内容(N)','brush','›'],['从下拉列表中选择(K)...','','Alt+↓']],
    [['筛选(L)','filter','›'],['排序(U)','line_spacing','›']],
    [['插入图表','chart_change_style'],['插入批注(M)','bubble_add_three','Shift+F2']],
    [['超链接(H)...','shared','Ctrl+K'],['格式刷(O)','brush'],['设置单元格格式(F)...','setup','Ctrl+1']],
    [['开启内容自动隐藏(Q)','admin']],
    [['表格样式','et_format','☆'],['智能分列(Z)...','align_center'],['更多会员专享(B)','','›']]
  ];
  function menuRow(label,glyph,hint,action){
    const row=document.createElement(action?'button':'div');
    row.className='fin-menu-row';
    row.innerHTML='<span class="fin-glyph">'+icon(glyph,16)+'</span><span></span><small></small>';
    row.children[1].textContent=label;
    row.lastChild.textContent=hint||'';
    if(action){row.type='button';row.onclick=action;row.setAttribute('role','menuitem');}
    return row;
  }
  function context(tab,event){
    event.preventDefault();dismiss();
    const list=document.createElement('div');menu=list;list.className='fin-menu';list.setAttribute('role','menu');
    const native=document.createElement('div');native.className='fin-native';
    const toolbar=document.createElement('div');toolbar.className='fin-copy';
    ['copy','cut','paste','paste','paste'].forEach((name,index)=>{
      const item=document.createElement('span');item.innerHTML=icon(name,20);item.title=['复制','剪切','粘贴','粘贴文本','选择性粘贴'][index];
      if(index>2)item.dataset.variant=index===3?'ab':'☷';
      toolbar.append(item);
    });
    native.append(toolbar,document.createElement('hr'));
    const sub=document.createElement('section');sub.className='fin-sub';sub.hidden=true;sub.setAttribute('role','menu');
    sub.innerHTML='<strong>推荐快捷指令</strong>';
    const entry=menuRow('AI 表格助手','bubble_add_three','›',showSub);
    entry.setAttribute('aria-haspopup','menu');entry.setAttribute('aria-expanded','false');
    function positionSub(){
      const rect=list.getBoundingClientRect(), available=innerWidth-rect.right;
      sub.style.left=Math.max(4,available>=sub.offsetWidth-4?rect.right-4:rect.left-sub.offsetWidth+4)+'px';
      sub.style.top=Math.max(4,Math.min(entry.getBoundingClientRect().top,innerHeight-sub.offsetHeight-4))+'px';
    }
    function showSub(){sub.hidden=false;entry.setAttribute('aria-expanded','true');positionSub();}
    entry.onpointerenter=showSub;entry.onfocus=showSub;
    native.append(entry);
    menuGroups.forEach(group=>{
      native.append(document.createElement('hr'));
      group.forEach(fields=>{
        const row=menuRow(...fields);
        row.onpointerenter=()=>{sub.hidden=true;entry.setAttribute('aria-expanded','false');};
        native.append(row);
      });
    });
    const add=(label,glyph,prompt)=>sub.append(menuRow(label,glyph,'',()=>{dismiss();fill(tab,prompt);}));
    ['智能分类','隔行标记','所有单元格设置为居中对齐'].forEach(label=>add(label,'pushpin',label));
    function populate(){
      if(menu!==list)return;
      sub.querySelectorAll('i').forEach(item=>item.remove());
      const ctx=Editors.getContext(tab);
      const suffix=ctx?.a1?'\n选区：应收明细!'+ctx.a1:'';
      tasks.forEach(task=>add(task.menu,'bubble',task.local+suffix));
      sub.append(document.createElement('hr'));add('自定义提问','bubble_add_three','');
      sub.append(document.createElement('hr'),menuRow('设置','setup','›'));
      if(!sub.hidden)positionSub();
    }
    list.append(native,sub);document.body.append(list);
    const delay=ready(tab);
    if(delay){tasks.forEach(()=>sub.append(document.createElement('i')));setTimeout(populate,delay);}else populate();
    list.style.left=Math.max(4,Math.min(event.clientX,innerWidth-list.offsetWidth-4))+'px';
    list.style.top=Math.max(4,Math.min(event.clientY,innerHeight-list.offsetHeight-4))+'px';
  }
  function mount(root,tab){
    dismiss();root.classList.toggle('fin-editor',!!bookOf(tab));if(!bookOf(tab))return;
    const grid=root.querySelector('.et-grid-wrap'),bar=root.querySelector('.et-sheet-bar');
    const surface=document.createElement('div');surface.className='fin-summary';surface.hidden=true;bar.before(surface);
    const sheet=button('应收明细',()=>select(false),'sheet-tab'),summary=button('账龄汇总',()=>select(true),'sheet-tab');
    bar.replaceChildren(sheet,summary);
    function select(active){
      tab.finSummaryOpen=active;grid.hidden=active;surface.hidden=!active;
      sheet.setAttribute('aria-pressed',String(!active));summary.setAttribute('aria-pressed',String(active));
      if(active)tab.drawFinanceSummary();
    }
    tab.drawFinanceSummary=()=>{
      if(!tab.finSummaryOpen)return;
      const rules=tab.finReportRules||defaults, data=analyze(tab,rules,'');
      surface.innerHTML='<h2>应收账龄汇总</h2><p></p><table><thead><tr><th>账龄区间</th><th>未收余额（元）</th><th>占比</th></tr></thead><tbody></tbody></table>';
      surface.querySelector('p').textContent=bookOf(tab).cutoff+'　｜　按'+rules.basis+'计算';
      const body=surface.querySelector('tbody');
      for(const group of [...data.buckets,{label:'合计',sum:data.total}]){
        const line=body.insertRow();for(const field of [group.label,amount(group.sum),(data.total?100*group.sum/data.total:0).toFixed(1)+'%'])line.insertCell().textContent=field;
      }
    };
    select(!!tab.finSummaryOpen);
    const control=root.querySelector('.skills-demo-switch');control.replaceChildren();
    const panel=document.createElement('section');panel.hidden=true;panel.className='fin-cues';
    const toggle=button('演示提词 ▴',()=>{panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));});
    panel.innerHTML='<strong>连续对话</strong>';
    cues.forEach(label=>panel.append(button(label,()=>{fill(tab,label);panel.hidden=true;toggle.setAttribute('aria-expanded','false');})));
    control.append(toggle,panel,button('切换月末台账',()=>App.openDoc('et',FinanceBooks.books.find(item=>item.name!==tab.name).name)));
    const link=document.createElement('a');link.textContent='下载工作簿';link.href='assets/finance/'+encodeURIComponent(tab.name);link.download=tab.name;control.append(link);
    root.querySelector('.et-grid-wrap').oncontextmenu=event=>context(tab,event);
  }
  document.addEventListener('contextmenu',event=>{
    const tab=window.App?.tabs.find(item=>item.id===App.activeId);
    if(tab && bookOf(tab) && event.target.closest('[class*="lui-et"],#btn-lingxi'))context(tab,event);
  });
  function execution(report,tab,request) {
    const done={type:'done',content:report.choices?'请在下方确认本次使用的业务口径。':report.content};
    if (!report.follow && !report.choices && !report.link) return [done];
    if (report.choices || report.link) return [
      {type:'thinking',content:'核对本次生效的规则、已有个人技能和适用范围。'},
      {type:'tool_call',toolName:'skill',content:report.link?'保存个人技能及业务口径':'检查已有版本与规则变更'},
      done
    ];
    const check=/核对|勾稽/.test(request), anomalies=/异常记录/.test(request);
    return [
      {type:'thinking',content:'先确认台账的截止日期和可用字段，再匹配本次任务使用的业务口径。'},
      {type:'tool_call',toolName:'read_range',content:'读取「应收明细」的 '+report.count+' 笔记录'},
      {type:'understanding',content:'已找到开票日期、合同到期日、累计回款和未收余额，可按当前口径计算。'},
      {type:'tool_call',toolName:'analyze_sheet',content:check?'逐笔校验应收额、已回款与未收余额':anomalies?'定位超过风险阈值的发票':'计算账龄分段并汇总未收余额'},
      done
    ];
  }
  function progress(session) {
    const card=session.view?.inputCard,plan=session.financePlan;
    if (!card || !plan) return;
    let panel=card.previousElementSibling;
    if (!panel?.classList.contains('ag-task-progress')) {
      panel=document.createElement('section');panel.className='ag-task-progress';panel.setAttribute('aria-label','任务阶段');
      panel.innerHTML='<button type="button" class="ag-task-progress-toggle"><span class="ag-task-progress-indicator"></span><span class="ag-task-progress-summary" role="status"></span><span class="ag-task-progress-caret"></span></button><ol class="ag-task-progress-list"></ol>';
      panel.querySelector('button').onclick=()=>{session.financePlan.expanded=!session.financePlan.expanded;progress(session);};
      card.before(panel);card.classList.add('has-task-progress');
    }
    const toggle=panel.querySelector('button'),list=panel.querySelector('ol');
    toggle.setAttribute('aria-expanded',String(plan.expanded));
    panel.classList.toggle('is-complete',!!plan.complete);
    panel.classList.toggle('is-waiting',!!plan.waiting);
    panel.querySelector('.ag-task-progress-summary').textContent=plan.waiting?'等待确认业务口径':plan.complete?'任务完成':plan.current<0?'生成任务计划':(plan.current+1)+'. '+plan.stages[plan.current];
    panel.querySelector('.ag-task-progress-indicator').innerHTML=plan.complete?icon('tick_shape',12):'';
    panel.querySelector('.ag-task-progress-caret').innerHTML=icon(plan.expanded?'arrow_down_s':'arrow_up_s',16);
    list.hidden=!plan.expanded;list.replaceChildren();
    if (!plan.expanded)return;
    plan.stages.forEach((label,index)=>{
      const done=plan.complete || index<plan.current,active=!done && index===plan.current;
      const row=document.createElement('li');
      row.className='ag-task-progress-row'+(done?' is-done':active?' is-active':'');
      row.innerHTML='<span class="ag-task-progress-number"></span><span class="ag-task-progress-label"></span><span class="ag-task-progress-row-status"></span>';
      row.firstChild.textContent=index+1;row.children[1].textContent=label;
      if(done)row.lastChild.innerHTML=icon('tick_shape',12);
      else row.lastChild.classList.add(active&&!plan.waiting?'is-loading':'is-pending');
      list.append(row);
    });
  }
  function clarification(session,report) {
    const use=session.financeState?.pending?.kind==='use';
    const descriptions={'确认创建个人技能':'保存到「我的技能」，后续同类台账可直接复用。','仅本次使用':'本次报告使用这些规则。','另存为新技能':'保留已有技能，另外保存本次规则。','系统标准口径':'按系统技能的默认规则执行。','取消':'返回对话。'};
    return {question:use?'本次要使用哪个技能？':'如何保存本次业务规则？',context:report.content,optionsLabel:use?'选择技能':'保存方式',
      options:report.choices.map(label=>({value:label,label,rule:label,desc:descriptions[label]||(label.startsWith('更新「')?'将本次变更写入所选技能。':undefined)}))};
  }
  window.FinanceDemo={skills,welcome,mount,reply,actions,execution,progress,clarification,chips:tab=>ready(tab)?[]:tasks.slice(0,3).map(task=>({label:task.chip,prompt:task.local})),
    selectSkill(tab,name,personal){const skill=personal?skills().find(item=>item.name===name):null;
      if(!skill && name!==standard)return false;
      stateFor(Agent.sessions[tab.id]).explicit=skill?.name||null;
      fill(tab,'使用「'+name+'」分析本期应收账龄。');return true;}
  };
})();
