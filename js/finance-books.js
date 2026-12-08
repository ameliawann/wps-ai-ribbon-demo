(() => {
  'use strict';
  const day = 86400000;
  const date = stamp => new Date(stamp).toISOString().slice(0, 10);
  const money = value => value.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const header = ['客户编码','客户名称','销售区域','合同编号','发票号码','开票日期','合同到期日','账期（天）','币种','含税应收额','累计回款','未收余额','核销状态','关联方','业务负责人','业务类型'];
  const cities = ['苏州','杭州','上海','宁波','南京','无锡','合肥','嘉兴','厦门','广州','成都','青岛'];
  const companies = ['启禾精密设备','嘉澜供应链','恒越工业技术'];
  const regions = ['华东','华东','华东','华东','华东','华东','华东','华东','华南','华南','西南','华北'];
  const names = ['许桐','陆宁','程昱','方舟','沈一然','杨帆'];
  const customers = Array.from({length:36}, (_, index) => [`C${1001+index}`, cities[index%12]+companies[Math.floor(index/12)]+'有限公司',regions[index%12]]);
  const ledger = Array.from({length:216}, (_, index) => {
    const client = (index*13 + Math.floor(index/36))%36;
    const issued = Date.UTC(2026,1,1) + Math.floor(index*302/216)*day;
    const terms = [30,45,60,90][client%4];
    const gross = Math.round((7900 + (index*35717 % 263700))*1.13*100)/100;
    return {client, issued, terms, gross, due:issued+terms*day, index};
  });
  const books = ['2026-10-31','2026-11-30'].map(cutoff => {
    const rows = ledger.filter(item => item.issued <= Date.parse(cutoff)).map(({client,issued,terms,gross,due,index}) => {
      const elapsed = (Date.parse(cutoff)-due)/day;
      const fraction = elapsed < -15 ? 0 : elapsed < 1 ? [0,.2,.3][index%3] : [1,.7,.35,0,1,.9][index%6];
      const paid = Math.round(gross*fraction*100)/100, balance = Math.round((gross-paid)*100)/100;
      return [...customers[client], 'HT26-'+String(10001+index), '2631'+String(52000001+index),date(issued),date(due),terms,'CNY',gross,paid,balance,paid===0?'未核销':balance===0?'已核销':'部分核销',client%11===0?'是':'否',names[client%6],['设备销售','维保服务','备件销售'][index%3]];
    });
    const name = '应收款项明细台账（'+cutoff.slice(0,7)+'）.xlsx';
    const order=[0,1,5,6,9,10,11,12,4,3,7,8,2,13,14,15];
    return {name,cutoff,header:order.map(column=>header[column]),rows:rows.reverse().map(row=>order.map(column=>row[column]))};
  });
  function records(tab) {
    const book = books.find(item => item.name === tab.name);
    const cells = tab.doc.cells;
    return book.rows.map((row,index) => {
      const field = column => cells[column+(index+2)];
      return {client:field('B'), invoice:field('I'), issued:field('C'), due:field('D'), related:field('N')==='是', region:field('M'),
        gross:Number(String(field('E')).replaceAll(',','')),paid:Number(String(field('F')).replaceAll(',','')),
        balance:Number(String(field('G')).replaceAll(',','')), cutoff:book.cutoff};
    });
  }
  for (const book of books) {
    window.MOCK_SEED.etFiles[book.name] = {header:book.header,rows:book.rows.map(row => row.map((value,index) => index>=4 && index<=6 ? money(value) : String(value)))};
  }
  window.MOCK_FILES.unshift(...books.map(book => ({name:book.name,type:'et',location:'财务共享中心',creator:'应收会计',modified:book.cutoff,size:book.rows.length+' 笔'})));
  window.FinanceBooks = {books, money, records, find:name => books.find(book => book.name===name)};
})();
