import io
t = io.open('backend/apps/customers/models.py','r',encoding='utf-8',errors='replace').read().splitlines()
out = []
for i in range(1, 160):
    out.append(str(i) + ' ' + t[i-1])
io.open('C:/Users/LOQ/AppData/Local/Temp/opencode/customer_model.txt','w',encoding='utf-8').write('\n'.join(out))
print('done')
