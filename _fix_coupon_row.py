import io
path = r'front\monshi.html'
with io.open(path, 'r', encoding='utf-8', newline='') as f:
    lines = f.readlines()
# line 8734 (1-indexed) is the product cell; insert customer cell after it
i = 8733  # 0-indexed for line 8734
assert 'discount-percent-cell' not in lines[i], lines[i]
# line index 8734 (1-indexed) = 8733 (0-indexed) should be product cell
print(repr(lines[8732][:80]))
print(repr(lines[8733][:80]))
# insert after line 8734 (index 8733)
insert = "                            <td><span style=\"color:var(--text-light);font-size:13px;\">${d.customerName ? escapeHtml(d.customerName) : 'همگانی'}</span></td>\n"
lines.insert(8734, insert)
with io.open(path, 'w', encoding='utf-8', newline='') as f:
    f.writelines(lines)
print('done')
