import io, re
t = io.open('front/dashbord.html','r',encoding='utf-8',errors='replace').read()
matches = re.findall(r'id="[^"]*section[^"]*"', t, re.I)
print(len(matches))
for m in matches[:40]:
    print(m)
# also find panel-section ids
matches2 = re.findall(r'id="section-[a-zA-Z-]+"', t)
print('section- count:', len(matches2))
for m in matches2:
    print(m)
