import io, re
t = io.open('front/dashbord.html','r',encoding='utf-8',errors='replace').read()
for m in re.finditer(r'id="section-[a-zA-Z-]+"', t):
    print(m.start(), m.group(0))
print('TOTAL', len(re.findall(r'id="section-[a-zA-Z-]+"', t)))
