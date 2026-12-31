'use strict';
const { archive } = require('./charx_fixture');
// Without arguments one line in Helvetica; otherwise text codes (hex) in a CJK font the file only names.
function pdf(ordering, encoding, codes) {
  const stream = `BT /F1 12 Tf 40 100 Td ${codes ? `<${codes}>` : '(PDF attachment text)'} Tj ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    codes
      ? `<< /Type /Font /Subtype /Type0 /BaseFont /Song /Encoding /${encoding} /DescendantFonts [6 0 R] >>`
      : '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  if (codes)
    objects.push(
      `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Song /CIDSystemInfo << /Registry (Adobe) /Ordering (${ordering}) /Supplement 0 >> /DW 1000 /FontDescriptor 7 0 R >>`,
      '<< /Type /FontDescriptor /FontName /Song /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >>'
    );
  let text = '%PDF-1.4\n', offsets = [0];
  objects.forEach((object, index) => { offsets.push(text.length); text += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = text.length;
  text += `xref\n0 ${offsets.length}\n0000000000 65535 f \n` + offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(text + `trailer\n<< /Root 1 0 R /Size ${offsets.length} >>\nstartxref\n${xref}\n%%EOF\n`);
}
const epub = archive({
  'mimetype': 'application/epub+zip',
  'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
  'OPS/book.opf': '<package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
  'OPS/a.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml"><body>第二章\n文本 A</body></html>',
  'OPS/b.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml"><body>第一章\n文本 B</body></html>',
});
const article = '<html><head><title>资料文章</title></head><body><nav>导航条</nav><article><h1>资料文章</h1>' +
  Array.from({ length: 8 }, (_, index) => '<p>' + ('第 ' + index + ' 段有足够长的内容，用于正文提取。').repeat(30) + '</p>').join('') + '</article></body></html>';
// [what the reader must find, the file]
const cjkPdfs = [
  ['中文', pdf('GB1', 'UniGB-UCS2-H', '4E2D6587')],
  ['中文', pdf('GB1', 'GBK-EUC-H', 'D6D0CEC4')],
  ['繁體', pdf('CNS1', 'ETen-B5-H', 'C163C5E9')],
  ['日本', pdf('Japan1', '90ms-RKSJ-H', '93FA967B')],
  ['한국', pdf('Korea1', 'KSCms-UHC-H', 'C7D1B1B9')],
];
module.exports = { cjkPdfs, pdf: pdf(), epub, article };
