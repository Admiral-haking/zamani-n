import io
path = r'front\monshi.html'
with io.open(path, 'r', encoding='utf-8', newline='') as f:
    text = f.read()

old = '<input type="text" id="discountCustomerSearch" placeholder="جستجو بر اساس نام یا کد ملی مشتری..." autocomplete="off" />'
new = '''<label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer;font-size:13px;color:var(--text-gray);">
                                    <input type="checkbox" id="discountAllCustomers" style="accent-color:var(--mustard-yellow);" />
                                    اعمال برای همه مشتریان (عمومی / همگانی)
                                </label>
                                <input type="text" id="discountCustomerSearch" placeholder="جستجو بر اساس نام یا کد ملی مشتری..." autocomplete="off" />'''
assert old in text, 'input not found'
text = text.replace(old, new, 1)

# Add JS handler after dCustSearch declaration block start
old2 = "            const dCustSearch = document.getElementById('discountCustomerSearch');"
new2 = """            const dAllCust = document.getElementById('discountAllCustomers');
            const dCustSearch = document.getElementById('discountCustomerSearch');"""
assert old2 in text
text = text.replace(old2, new2, 1)

# Add toggle handler after the if(dCustSearch && dCustResults) block's closing - instead, insert before saveDiscountBtn handler
anchor = "            document.getElementById('saveDiscountBtn').addEventListener('click', function() {"
handler = """            if (dAllCust) {
                dAllCust.addEventListener('change', function() {
                    const checked = this.checked;
                    if (dCustSearch) { dCustSearch.disabled = checked; if (checked) dCustSearch.value = ''; }
                    if (checked) {
                        if (dCustId) dCustId.value = '';
                        if (dCustNatId) dCustNatId.value = '';
                        if (dCustName) dCustName.value = '';
                        if (dCustResults) { dCustResults.style.display = 'none'; dCustResults.innerHTML = ''; }
                    }
                });
            }

"""
assert anchor in text
text = text.replace(anchor, handler + anchor, 1)

# In saveDiscountBtn, override cust fields if all customers checked
old3 = "                const custId = dCustId ? dCustId.value : '';\n                const custNatId = dCustNatId ? dCustNatId.value : '';\n                const custName = dCustName ? dCustName.value : '';"
new3 = "                const allCust = dAllCust && dAllCust.checked;\n                const custId = allCust ? '' : (dCustId ? dCustId.value : '');\n                const custNatId = allCust ? '' : (dCustNatId ? dCustNatId.value : '');\n                const custName = allCust ? '' : (dCustName ? dCustName.value : '');"
assert old3 in text
text = text.replace(old3, new3, 1)

# Reset checkbox in resetDiscountCustomerPicker and cancel
old4 = "            function resetDiscountCustomerPicker() {\n                if (dCustSearch) dCustSearch.value = '';"
new4 = "            function resetDiscountCustomerPicker() {\n                if (dAllCust) dAllCust.checked = false;\n                if (dCustSearch) { dCustSearch.value = ''; dCustSearch.disabled = false; }"
assert old4 in text
text = text.replace(old4, new4, 1)

io.open(path, 'w', encoding='utf-8', newline='').write(text)
print('done')
