const {chromium}=require('playwright');const D=__dirname+'/';
const K='#2b2523',BR='#a8704a';
const defs=`<defs><linearGradient id=mo x1=0 y1=0 x2=0 y2=1><stop offset=0 stop-color="#5f2020"/><stop offset=1 stop-color="#9a4540"/></linearGradient></defs>`;let id=0;
// coordinates: 6x crop of the sheet, face centre x=557; eye on the viewer's right
const eye=(u=0,l=0,ir=1)=>{const i=id++,W=`M590,${536-u*.4} C604,${524-u} 640,${519-u} 666,${528-u*.5} C664,${541+l*.6} 648,${551+l} 626,${551+l} C608,${551+l} 596,${545+l*.6} 590,${536-u*.4}Z`;return `<clipPath id=c${i}><path d="${W}"/></clipPath><path d="${W}" fill="#f3ece4"/><g clip-path="url(#c${i})"><ellipse cx=627 cy=${536-u*.3} rx=${14.5*ir} ry=${16.5*ir} fill="#1c1513"/><ellipse cx=627 cy=${540-u*.3} rx=${10*ir} ry=${10*ir} fill="#4a3024"/><ellipse cx=627 cy=${536-u*.3} rx=${6.5*ir} ry=${8*ir} fill="#0f0b0a"/><rect x=585 y=${516-u*1.1} width=90 height=${11} fill="#4a3530" opacity=.35 /><circle cx=621 cy=${530-u*.4} r=3.2 fill="#fff"/></g>
<path d="M584,${540-u*.4} C600,${522-u} 640,${514-u} 664,${521-u*.6} L675,${517-u*.4} L669,${526-u*.4} L672,${532-u*.3} L664,${531-u*.4} C640,${524-u} 610,${527-u} 584,${540-u*.4}Z" fill="${K}"/><path d="M606,${553+l} Q632,${558+l} 658,${546+l*.8}" stroke="${BR}" stroke-width=2.2 fill=none stroke-linecap=round />`;};
const shut=c=>c?`<path d="M588,545 C605,526 650,522 672,538 L664,540 C645,530 610,533 590,547Z" fill="${K}"/>`:`<path d="M588,533 C606,546 648,548 672,533 L668,541 C648,555 606,552 588,537Z" fill="${K}"/>`;
const brow=(a=0,b=0,d=0)=>`<path d="M576,${529+a+d} L582,${518+a+d} L654,${477+b+d} L686,${489+b+d} L660,${499+b+d} L592,${531+a+d}Z" fill="${K}"/>`;
const mus=(d=0,e=0)=>`<path d="M557,${634+d} L578,${635+d} L606,${647+d+e*.4} L633,${670+d+e} L622,${674+d+e} L598,${664+d+e*.6} L574,${655+d} L557,${652+d}Z" fill="${K}"/>`;
const M={n:`<path d="M536,664 Q557,659 580,664" stroke="#7a4632" stroke-width=3 fill=none stroke-linecap=round /><path d="M534,686 L582,686 L570,692 L545,692Z" fill="#d79a72"/>`,s:`<path d="M526,660 Q557,676 590,660" stroke="#7a4632" stroke-width=3.2 fill=none stroke-linecap=round /><path d="M538,690 L578,690 L568,695 L547,695Z" fill="#d79a72"/>`,
a:`<path d="M524,662 L590,662 L596,684 L580,700 L536,700 L519,684Z" fill="url(#mo)" stroke="#3c1a16" stroke-width=2.6 /><path d="M529,664 L586,664 L584,672 L531,672Z" fill="#fff"/><path d="M538,697 L576,697 L570,688 L545,688Z" fill="#cf7468"/>`,
o:`<path d="M542,664 L572,664 L577,680 L568,692 L547,692 L538,680Z" fill="url(#mo)" stroke="#3c1a16" stroke-width=2.6 />`,g:`<path d="M526,663 L588,663 L592,678 L582,686 L532,686 L522,678Z" fill="#fff" stroke="#3c1a16" stroke-width=2.6 /><path d="M524,674 H590 M540,663 V686 M557,663 V686 M574,663 V686" stroke="#a99" stroke-width=1.5 />`};
const wr=`<path d="M553,505 L549,522 M561,505 L565,522" stroke="${BR}" stroke-width=2.2 stroke-linecap=round opacity=.7 />`;
const mir=s=>`<g transform="translate(1114 0) scale(-1 1)">${s}</g>`;

const CH=process.env.CH,YO={katsuie:1,nagahide:0,tokichiro:0,mitsuhide:0,ieyasu:0,katsumasa:0}[CH];
const thick=(d=0,e=0)=>`<path d="M557,${628+d} L590,${628+d} L625,${640+d+e*.4} L662,${668+d+e} L668,${700+d} L632,${690+d+e} L612,${668+d+e*.6} L580,${655+d} L557,${655+d}Z" fill="${K}"/>`;
const thin=(d=0,e=0)=>`<path d="M557,${640+d} L580,${640+d} L612,${648+d+e*.4} L640,${640+d+e} L647,${643+d+e} L618,${658+d+e*.7} L580,${651+d} L557,${649+d}Z" fill="${K}"/>`;
const none=()=>'';const mu={katsuie:thick,tokichiro:thin,mitsuhide:none,ieyasu:none}[CH]||mus;
const bw={katsuie:[4,1.25],mitsuhide:[-1,.86],ieyasu:[0,.95],tokichiro:[-1,1],nagahide:[0,.95],katsumasa:[1,.92]}[CH];
const brow2=(a=0,b_=0,d=0)=>`<g transform="translate(630 ${505+bw[0]}) scale(1 ${bw[1]}) translate(-630 -505)">${brow(a,b_,d)}</g>`;
const grin=`<path d="M516,650 Q530,664 557,667 Q590,668 606,652" stroke="#7a4632" stroke-width=3.2 fill=none stroke-linecap=round /><path d="M538,686 L578,686 L568,691 L547,691Z" fill="#d79a72"/>`;
const flat=`<path d="M530,663 Q557,660 586,664" stroke="#6a3a2a" stroke-width=3.2 fill=none stroke-linecap=round /><path d="M538,684 L578,684 L568,689 L547,689Z" fill="#d79a72"/>`;
const N0=CH==='tokichiro'?grin:(CH==='mitsuhide'||CH==='ieyasu')?flat:M.n,cr=CH==='katsuie'?`<path d="M596,566 Q622,578 650,566 M592,600 Q606,612 612,628" stroke="${BR}" stroke-width=2.4 fill=none opacity=.75 />`:'';
const wn=CH==='katsuie'?1:0;
const T=[[eye(),brow2(),N0,mu(),CH==='katsuie'],[eye(-1,-5),brow2(-12,-4,-3),M.s,mu(-2,-6),0],[eye(3,-2,.9),brow2(4,-10,3),M.a,mu(-3,2),1],[eye(12,3,.85),brow2(-14,-6,-12),M.o,mu(-2,1),0],[shut(0),brow2(6,0,5),M.g,mu(-2,0),1],[shut(1),brow2(-12,-4,-3),M.s,mu(-2,-6),0],[shut(0),brow2(),N0,mu(),0]];
const tile=([e,b,m,s,w])=>`<svg width=1024 height=1024 viewBox="417 450 280 280" style="display:block">${e}${mir(e)}${b}${mir(b)}${w?wr:''}${cr}${mir(cr)}${m}${s}${mir(s)}</svg>`;
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:4096,height:2048}});await p.setContent(`<style>body{margin:0;background:transparent}</style><svg width=0 height=0 style="position:absolute">${defs}</svg><div style="display:grid;grid-template-columns:repeat(4,1024px)">${T.map(tile).join('')}</div>`);await p.screenshot({path:D+'face_'+CH+'.png',omitBackground:true});await b.close();})();
