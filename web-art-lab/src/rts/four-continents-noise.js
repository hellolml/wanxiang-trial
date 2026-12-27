// Both detail atlases sample a small, periodic lattice many times. Cache
// each lattice only while creating one atlas. Keep double precision through
// interpolation so quantising the final texture produces the same bytes.
export function periodicHash(offset,multiplier){
 const tables=[];
 return (x,y,p)=>{
  let data=tables[p];
  if(!data){
   data=tables[p]=new Float64Array(p*p);
   for(let j=0;j<p;j++)for(let i=0;i<p;i++){
    const v=Math.sin(i*127.1+j*311.7+p*offset)*multiplier;
    data[j*p+i]=v-Math.floor(v);
   }
  }
  const i=(x%p+p)%p,j=(y%p+p)%p;
  return data[j*p+i];
 };
}
