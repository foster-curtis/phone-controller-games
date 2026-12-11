// CTM0: the checkpoint page stubs (SPEC §12.11) load with the brand head and no errors.
import { expect, test, watchErrors } from './helpers';

for (const [page, ctm] of [
  ['spike', 'CTM2'],
  ['camlab', 'CTM3'],
  ['mapview', 'CTM8'],
] as const) {
  test(`/${page}.html is a stub until ${ctm}`, async ({ page: p }) => {
    const errors = watchErrors(p);
    await p.goto(`/${page}.html`);
    await expect(p.locator(`body[data-entry=${page}]`)).toBeVisible();
    await expect(p.locator(`[data-stub=${page}]`)).toContainText(`Coming in ${ctm}`);
    expect(errors).toEqual([]);
  });
}
