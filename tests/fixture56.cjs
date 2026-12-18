// Synthetic test only. Never loaded by the application.
const proof={source:"field",observed:"2026-01-01",expires:"2027-01-01",approved:true,evidence:"test"};
const point=(id,x,y,side="left",extra={})=>({id,lat:34.89+y/10000,lng:128.64+x/10000,street:"test",side,level:0,...extra});
const edge=(from,to,kind="sidewalk",slope=1)=>({id:from+to,from,to,kind,...proof,access:"allowed",continuous:true,
  osmEdges:[],width:140,curb:1,surface:"asphalt",slope,crossSlope:1,...(kind==="crossing"?{nearCurb:1,farCurb:2}:{})});
const data={nodes:[{id:1,category:"transport"},{id:2,category:"school"}],polygons:[],field:{version:1,
 vertices:[point("a",0,0,"left",{place:1,role:"alight",direction:"test",...proof}),point("b",1,0),
 point("c",2,0),point("d",2,1,"right"),point("e",3,1,"right",{place:2,role:"gate",...proof}),
 point("f",1,-1),point("g",0,0,"left",{place:1,role:"board",direction:"test",...proof})],
 edges:[edge("a","b","link"),edge("b","c","sidewalk",7),edge("c","d","crossing"),edge("d","e","link"),
 edge("b","f","sidewalk",-2),edge("f","c","sidewalk",2)],closures:[]}};
const profile={minWidth:120,maxUp:8,maxDown:4,maxCross:2,maxCurb:2,surfaces:["asphalt"]};
module.exports={data,profile,edge,proof};
