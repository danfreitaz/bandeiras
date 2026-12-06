// ISO codes of 193 UN member states + Palestine and Holy See.
const fs=require('fs');
const codes='AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW'.split(' ');
const pt=new Intl.DisplayNames(['pt-BR'],{type:'region'});const overrides={VA:'Vaticano',CG:'República do Congo',CD:'República Democrática do Congo',KP:'Coreia do Norte',KR:'Coreia do Sul',PS:'Palestina',CZ:'Tchéquia',CI:'Costa do Marfim',MK:'Macedônia do Norte'};
if(codes.length!==195||new Set(codes).size!==195)throw Error('Invalid catalog '+codes.length);
fs.writeFileSync('lib/countries.json',JSON.stringify(codes.map(code=>({code,name:overrides[code]||pt.of(code)}))));
