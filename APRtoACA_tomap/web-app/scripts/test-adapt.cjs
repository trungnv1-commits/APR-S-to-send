const RE_PARENT = /^=(?:EC\d+(?:\+EC\d+)+|SUM\(EC\d+:EC\d+\)|EC\d+)$/;
const adapt = (f, c) => f.replace(/\bEC(?=\$?\d|:)/g, c);

const samples = [
  '=EC9',
  '=EC59+EC67+EC68',
  '=SUM(EC15:EC20)',
  '=EC72+EC134+EC196+EC258+EC320+EC382',
  "=SUMIFS('APR4120-OMC-CFA'!EC$8:EC$10000,'APR4120-OMC-CFA'!$AY$8:$AY$10000,IF(TRIM(CLEAN('CFA1-ToLE'!$AY15))=\"\",\"\",TRIM(CLEAN('CFA1-ToLE'!$AY15))))",
  "=SUMPRODUCT(('APR4120-GI-CFA'!EC$8:EC$20003)*('APR4120-GI-CFA'!$BD$8:$BD$20003=$BD15))",
];
for (const f of samples) {
  const parent = RE_PARENT.test(f);
  const jr = adapt(f, 'JR');
  console.log('');
  console.log('  isParent=' + parent);
  console.log('  orig:    ' + f);
  console.log('  adaptJR: ' + jr);
}
