import PDFDocument from "pdfkit";
export function invoice(res, o, c) {
  const pdf = new PDFDocument({
    size: "A4",
    margin: 48,
    info: { Author: c.name, Title: c.name + " · Invoice " + o.id },
  });
  res.type("application/pdf").attachment("INV-" + o.id + ".pdf");
  const b = o.customer,
    p = o.payments[0],
    money = (n) => "LKR " + Number(n).toFixed(2);
  if (c.invoiceLogo) pdf.image(c.invoiceLogo, 455, 45, { fit: [78, 48] });
  else {
    pdf
      .save()
      .translate(480, 40)
      .scale(0.83)
      .strokeColor("#B18B4C")
      .lineWidth(1.6)
      .path("M26 2C22 12 4 25 4 35a22 20 0 0 0 44 0C48 25 30 12 26 2Z")
      .stroke()
      .path(
        "M11 42h3l2-20h4l6 15 6-15h4l2 20h3v1H31v-1h3l-1.5-17L25 44l-7.5-18L16 42h4v1h-9zM26 14l2.5 4-2.5 4-2.5-4z",
      )
      .fill("#B18B4C")
      .restore();
  }
  pdf
    .fillColor("#38231C")
    .font("Times-Roman")
    .fontSize(28)
    .text(c.name, 48, 48, { width: 390 })
    .fontSize(10)
    .text([c.address, c.phone, c.email].filter(Boolean).join(" | "));
  pdf
    .font("Helvetica")
    .fontSize(10)
    .fillColor("#80612d")
    .text(c.tagline)
    .moveDown()
    .text("INVOICE   /   INV-" + o.id)
    .moveDown(2);
  pdf
    .fillColor("#38231C")
    .text(
      "Order " +
        o.id +
        "     " +
        new Date(o.createdAt).toISOString().slice(0, 10),
    );
  pdf
    .moveDown()
    .text(b.name + "   |   " + b.mobile + "   |   " + b.email)
    .text([b.address, b.city, b.district, b.postal].join(", "))
    .moveDown(2);
  pdf
    .font("Helvetica-Bold")
    .text(
      "FRAGRANCE                                        SIZE             QTY             UNIT                       AMOUNT",
    )
    .moveDown();
  for (const i of o.orderItems) {
    if (pdf.y > 700) pdf.addPage();
    const y = pdf.y;
    pdf
      .font("Helvetica")
      .text(i.ml + " ml", 242, y, { width: 56 })
      .text(String(i.qty), 303, y, { width: 35 })
      .text(money(i.price), 348, y, { width: 95 })
      .text(money(i.price * i.qty), 440, y, { width: 105, align: "right" });
    pdf.text(i.brand + " " + i.name, 48, y, { width: 185 });
    pdf.y = Math.max(pdf.y, y + 18) + 9;
  }
  if (pdf.y > 650) pdf.addPage();
  for (const [label, n] of [
    ["Subtotal", o.subtotal],
    ["Discount", -o.discount],
    ["Delivery", o.delivery],
    ["Tax", o.tax || 0],
    ["Total", o.total],
  ]) {
    pdf
      .font(label === "Total" ? "Helvetica-Bold" : "Helvetica")
      .text(label + "       " + money(n), 48, pdf.y, {
        width: 497,
        align: "right",
      })
      .moveDown(0.6);
  }
  pdf.moveDown().text(p.method + "   /   " + p.status + "   /   " + o.status);
  pdf.pipe(res);
  pdf.end();
}
export function packing(res, o, c) {
  const pdf = new PDFDocument({ size: "A4", margin: 48 });
  const b = o.customer;
  pdf
    .fontSize(24)
    .text(c.name)
    .fontSize(16)
    .text("Packing slip · " + o.id)
    .moveDown()
    .fontSize(12)
    .text(
      [b.name, b.mobile, b.address, b.city, b.district, b.postal, b.notes]
        .filter(Boolean)
        .join("\n"),
    )
    .moveDown();
  for (const i of o.parts?.length ? o.parts : o.orderItems)
    pdf
      .text("[   ]   " + i.qty + " x " + i.name + " · " + i.ml + " ml")
      .moveDown();
  res.type("application/pdf").attachment("packing-" + o.id + ".pdf");
  pdf.pipe(res);
  pdf.end();
}
