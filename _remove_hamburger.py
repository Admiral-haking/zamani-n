import io

files = [
    'front/monshi.html',
    'front/cart.html',
    'front/js/product-map.js',
    'front/index.html',
]
needle = 'همبرگر ۹۰ درصد'
for f in files:
    path = f
    with io.open(path, 'r', encoding='utf-8', newline='') as fh:
        lines = fh.readlines()
    new_lines = [ln for ln in lines if needle not in ln]
    removed = len(lines) - len(new_lines)
    with io.open(path, 'w', encoding='utf-8', newline='') as fh:
        fh.writelines(new_lines)
    print(f, 'removed', removed, 'lines')
