import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function samplePdf() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const wine = rgb(0.44, 0.18, 0.24);
  const ink = rgb(0.17, 0.16, 0.16);
  function line(text, y, size = 12, heading = false) {
    page.drawText(text, { x: 55, y, size, font: heading ? bold : regular, color: heading ? wine : ink });
  }
  line('QUALIFI    /    FICTIONAL PRACTICE CV', 770, 11, true);
  line('Maya Chen', 694, 36, true);
  line('Junior frontend developer   |   maya@example.org', 661, 15);
  page.drawLine({ start: { x: 55, y: 630 }, end: { x: 540, y: 630 }, color: wine, thickness: 1 });
  line('Profile', 584, 17, true);
  line('Student developer interested in accessible forms and responsive layouts.', 555);
  line('I build small web projects and test them with classmates.', 533);
  line('Selected project', 465, 17, true);
  line('Campus events directory', 430, 14, true);
  line('Built a searchable list of student events using HTML, CSS and JavaScript.', 402);
  line('Added keyboard navigation and tested the layout on mobile screens.', 380);
  line('Skills', 311, 17, true);
  line('HTML and CSS   /   Intermediate', 280);
  line('JavaScript   /   Beginner', 256);
  line('Practice file only. All details are fictional.', 64, 10, true);
  return Buffer.from(await pdf.save());
}
