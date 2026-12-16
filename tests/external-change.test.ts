import { describe, expect, it } from 'vitest';
import { zhT } from '../preFix/i18n/translate';
import { decideExternalChange, deletedNotice } from '../preFix/workbench/external-change';

describe('decideExternalChange', () => {
  it('忽略内容没变的 fs.watch 噪音', () => {
    expect(decideExternalChange({ dirty: false, knownText: 'abc', currentText: 'abc' }, zhT))
      .toEqual({ kind: 'ignore' });
    expect(decideExternalChange({ dirty: true, knownText: 'abc', currentText: 'abc' }, zhT))
      .toEqual({ kind: 'ignore' });
  });

  it('未保存编辑不参与比较：磁盘基线没变就不该报「磁盘已变化」', () => {
    // 用户改了正文但没保存，磁盘仍是打开时那份基线内容，此时必须判定为无变化。
    expect(decideExternalChange({ dirty: true, knownText: 'abc', currentText: 'abc' }, zhT))
      .toEqual({ kind: 'ignore' });
  });

  it('干净文档静默重载，不打断切换', () => {
    expect(decideExternalChange({ dirty: false, knownText: 'abc', currentText: 'xyz' }, zhT))
      .toEqual({ kind: 'reload' });
  });

  it('有未保存内容时只提示，不覆盖用户输入', () => {
    const decision = decideExternalChange({ dirty: true, knownText: 'abc', currentText: 'xyz' }, zhT);

    expect(decision.kind).toBe('notify');
    expect(decision.kind === 'notify' && decision.message).toContain('未保存内容已保留');
  });

  it('删除提示与重载提示是两种不同措辞', () => {
    expect(deletedNotice(zhT)).toContain('已被删除或移动');
    expect(deletedNotice(zhT)).not.toContain('未保存内容已保留');
  });
});
