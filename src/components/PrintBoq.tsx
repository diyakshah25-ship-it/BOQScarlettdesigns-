import { Fragment } from 'react';
import { useStore } from '../store/store';
import { useProducts } from '../store/hooks';
import { formatAmountCell, formatInr } from '../lib/currency';
import { MEASURE, floorTotal, lineAmount, lineQty, projectTotal, roomTotal } from '../lib/quantities';
import { unitLabel } from '../lib/units';
import { renderDescription } from '../lib/description';
import { boqTypeTitle, documentTitle, formatDateDots, formatDateDash } from '../lib/format';
import type { Project } from '../types';

const cell = 'border border-[#BFBFBF] px-1.5 py-0.5 align-top break-words';
const TENTATIVE_WIDTHS = [7, 12, 30, 7, 8, 11, 12, 14, 48];
const DETAILED_WIDTHS = [7, 80, 30, 10, 8, 12, 14];
const TENTATIVE_SUM = TENTATIVE_WIDTHS.reduce((a, b) => a + b, 0);
const DETAILED_SUM = DETAILED_WIDTHS.reduce((a, b) => a + b, 0);

/** Print-only rendering of the BOQ in the office layouts (7.1 Cost Estimate, 7.2 BOQ). */
export function PrintBoq({ project }: { project: Project }) {
  const products = useProducts();
  const units = useStore((s) => s.library.units);
  const detailed = project.stage === 'Detailed';
  const total = projectTotal(project.floors, products);

  return (
    <div className="print-only text-[9pt]" style={{ fontFamily: 'Arial, sans-serif' }}>
      {project.floors.map((floor) => {
        let serial = 0;
        return (
          <section key={floor.id} style={{ breakAfter: 'page' }}>
            {detailed ? (
              <div className="mb-2 text-center">
                <div className="text-[12pt] font-bold">{project.name.toUpperCase()} {boqTypeTitle(project.boqType)}</div>
                <div>DT.: {formatDateDots(project.date)}</div>
              </div>
            ) : (
              <div className="mb-2">
                <div className="text-[13pt] font-bold text-navy">{project.name.toUpperCase()} | {documentTitle(project.boqType, project.stage)}: {floor.name.toUpperCase()}</div>
                <div className="italic text-slate-500">Units: {project.unitSystem === 'imperial' ? 'Imperial' : 'Metric'} | Date: {formatDateDash(project.date)} | Prepared by: {project.preparedBy}</div>
              </div>
            )}
            <table className="w-full table-fixed border-collapse">
              <colgroup>
                {(detailed ? DETAILED_WIDTHS : TENTATIVE_WIDTHS).map((w, i) => <col key={i} style={{ width: `${(100 * w) / (detailed ? DETAILED_SUM : TENTATIVE_SUM)}%` }} />)}
              </colgroup>
              <thead style={{ display: 'table-header-group' }}>
                {detailed ? (
                  <tr className="bg-slate-200 font-bold">
                    {['Sr. No.', 'Particular', 'Reference Image', 'Quantity', 'Unit', 'Rate', 'Amount'].map((h) => <th key={h} className={cell}>{h}</th>)}
                  </tr>
                ) : (
                  <tr className="bg-navy font-bold text-white">
                    {['SR. NO.', 'CODE', 'ITEM', 'NOS', 'UNIT', 'QTY', 'RATE (₹)', 'AMOUNT (₹)', 'CHECK'].map((h) => <th key={h} className={cell}>{h}</th>)}
                  </tr>
                )}
              </thead>
              <tbody>
                {detailed && <tr><td colSpan={7} className={`${cell} bg-[#FFF2CC] text-center text-[11pt] font-bold`}>{floor.name.toUpperCase()}</td></tr>}
                {floor.rooms.map((room) => (
                  <Fragment key={room.id}>
                    {detailed ? (
                      <tr><td colSpan={7} className={`${cell} bg-[#BDD7EE] font-bold`}>{room.name}</td></tr>
                    ) : (
                      <tr className="bg-band font-bold text-navy">
                        <td colSpan={8} className={cell}>{room.name}</td>
                        <td className={`${cell} font-normal text-check`}>{room.check}</td>
                      </tr>
                    )}
                    {room.lines.map((line) => {
                      serial++;
                      const product = products.get(line.code);
                      const basis = product?.basis ?? 'Count';
                      const qty = lineQty(line, basis);
                      const unit = unitLabel(units, basis, project.unitSystem);
                      const amount = formatAmountCell(lineAmount(line, basis));
                      const label = line.label || product?.item || line.code;
                      if (!detailed) {
                        return (
                          <tr key={line.id}>
                            <td className={cell}>{serial}</td><td className={cell}>{line.code}</td><td className={cell}>{label}</td>
                            <td className={cell}>{line.nos ?? ''}</td><td className={cell}>{unit}</td>
                            <td className={`${cell} ${qty === MEASURE ? 'font-bold text-measure' : ''}`}>{qty}</td>
                            <td className={`${cell} text-right`}>{line.rate ?? ''}</td><td className={`${cell} whitespace-nowrap text-right`}>{amount}</td>
                            <td className={`${cell} text-check`}>{line.check}</td>
                          </tr>
                        );
                      }
                      const desc = product ? renderDescription(product, project, line).text : line.descriptionOverride ?? '';
                      return (
                        <Fragment key={line.id}>
                          <tr style={{ breakInside: 'avoid' }}>
                            <td className={cell}>{serial}</td><td className={`${cell} font-bold`}>{label}</td><td className={cell} rowSpan={2}>
                              {product?.referenceImage && <img src={product.referenceImage} alt="" style={{ maxWidth: '5cm', maxHeight: '4cm' }} />}
                            </td>
                            <td className={cell}>{qty}</td><td className={cell}>{unit}</td>
                            <td className={`${cell} text-right`}>{line.rate ?? ''}</td><td className={`${cell} whitespace-nowrap text-right`}>{amount}</td>
                          </tr>
                          <tr style={{ breakInside: 'avoid' }}>
                            <td className={cell} /><td className={cell} style={{ textAlign: 'justify' }}>{desc}</td>
                            <td className={cell} /><td className={cell} /><td className={cell} /><td className={cell} />
                          </tr>
                        </Fragment>
                      );
                    })}
                    {detailed && (
                      <tr className="font-bold"><td colSpan={6} className={`${cell} text-right`}>TOTAL {room.name}</td><td className={`${cell} whitespace-nowrap text-right`}>{formatInr(roomTotal(room, products))}</td></tr>
                    )}
                  </Fragment>
                ))}
                <tr className={detailed ? 'font-bold' : 'bg-navy font-bold text-white'}>
                  <td colSpan={detailed ? 6 : 7} className={cell}>{detailed ? `TOTAL ${floor.name.toUpperCase()}` : 'GRAND TOTAL'}</td>
                  <td className={`${cell} whitespace-nowrap text-right`}>{formatInr(floorTotal(floor, products))}</td>
                  {!detailed && <td className={cell} />}
                </tr>
              </tbody>
            </table>
          </section>
        );
      })}
      <section>
        <table className="border-collapse">
          <tbody>
            <tr><td className={cell}>Project total</td><td className={`${cell} whitespace-nowrap text-right`}>{formatInr(total)}</td></tr>
            <tr className="font-bold"><td className={cell}>GRAND TOTAL FOR {project.numberOfUnits} nos</td><td className={`${cell} whitespace-nowrap text-right`}>{formatInr(total * project.numberOfUnits)}</td></tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}
