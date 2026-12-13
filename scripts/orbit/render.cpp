// Offline rendering pass for the two axisymmetric Sculta parts.
// Use their analytic surfaces to avoid faceting near the critical orbit.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>
using namespace std;
constexpr int W=1600,H=1200;
constexpr double pi=3.141592653589793;
struct RGB {
    double r,g,b;
    RGB operator+(RGB c) const {return {r+c.r,g+c.g,b+c.b};}
    RGB operator*(double f) const {return {r*f,g*f,b*f};}
};
double hash2(int i,int j) {
    unsigned n=unsigned(i)*1619u+unsigned(j)*31337u;
    n=(n^(n>>16))*0x7feb352du;
    n=(n^(n>>15))*0x846ca68bu;
    return (n^(n>>16))/4294967296.;
}
double smooth(double x) {x=clamp(x,0.,1.);return x*x*(3-2*x);}
double noise(double x,double y) {
    int i=floor(x),j=floor(y);
    double u=smooth(x-i),v=smooth(y-j);
    return (1-v)*((1-u)*hash2(i,j)+u*hash2(i+1,j))+v*((1-u)*hash2(i,j+1)+u*hash2(i+1,j+1));
}
double inner=1e9,outer=0,horizon=0;
RGB trace(double x,double y) {
    double b=hypot(x,y);
    if(b<.05)return {};
    double angle=atan2(.078,-y/b);
    double u=0,v=1/b,phi=0,transmission=1;
    RGB light{};
    for(int image=0; image<4; ++image,angle+=pi) {
        // Null geodesic in Schwarzschild radii, u = 1/r. Integrate to each disk crossing.
        while(phi<angle) {
            double h=min(.016,angle-phi);
            v+=.5*h*u*(1.5*u-1);
            u+=h*v;
            v+=.5*h*u*(1.5*u-1);
            phi+=h;
            if(u>=1 || u<=0)return light;
        }
        double r=1/u;
        if(r<inner || r>outer)continue;
        double a=atan2(sin(phi)*x/b,cos(phi));
        // Blend around the azimuth seam so the turbulence closes on itself.
        auto swirl=[&](double x,double k){
            return lerp(noise(x,(a+.9*r)*k),noise(x,(a-2*pi+.9*r)*k),smooth(a/pi));
        };
        double t=r+.08*swirl(r*4,6)+.045*sin(5*a+4*r);
        double f=0;
        for(double k=1;k<=64;k*=2)
            f+=(swirl(t*k*2.8,k*1.8)-.5)/pow(k,.34);
        double heat=exp(-.55*(r-inner))*smooth((r-inner)*3)*smooth((outer-r)/4);
        double brightness=heat*exp(2.55*f-.92*x/b)*transmission;
        double teal=smooth((r-4.2)/4+.24*x/b);
        RGB gas=RGB{1.,.19,.028}*(1-teal)+RGB{.045,.65,.47}*teal;
        light=light+(gas+RGB{.75,.69,.45}*(heat*heat*.53))*brightness*1.5;
        transmission*=.19;
    }
    return light;
}
int main(){
    string line,part;
    while(getline(cin,line)) {
        istringstream row(line);
        string tag;
        row>>tag;
        if(tag=="o")row>>part;
        double x,y,z;
        if(tag!="v" || !(row>>x>>y>>z))continue;
        if(part=="horizon")horizon=max(horizon,hypot(x,y,z));
        if(part=="disk"){inner=min(inner,hypot(x,y));outer=max(outer,hypot(x,y));}
    }
    if(!(horizon>0 && inner>horizon && outer>inner))return 1;
    inner/=horizon;outer/=horizon;
    vector<RGB> pixels(W*H);
    #pragma omp parallel for
    for(int j=0;j<H;++j)for(int i=0;i<W;++i) {
        RGB p{};
        for(int s=0;s<4;++s){
            double x=(i+(s%2)*.5+.25-W*.5)*23/W,y=(H*.5-j-(s/2)*.5-.25)*23/W;
            double b=hypot(x,y);
            p=p+(trace(.961*x+.277*y,.961*y-.277*x)
                + RGB{1,.59,.22}*(2*exp(-abs(b-2.598)*78)))*.25;
        }
        pixels[j*W+i]=p;
    }
    // Separable bloom at multiple scales, in linear light.
    auto out=pixels,tmp=pixels;
    for(int width:{4,10,20,36,58,88,130}){
        #pragma omp parallel for
        for(int j=0;j<H;++j){
            RGB sum{};
            for(int i=-width;i<W;++i){
                if(i+width<W)sum=sum+pixels[j*W+i+width];
                if(i>width)sum=sum+pixels[j*W+i-width-1]*-1;
                if(i>=0)tmp[j*W+i]=sum*(1./(width*2+1));
            }
        }
        for(int i=0;i<W;++i){
            RGB sum{};
            for(int j=-width;j<H;++j){
                if(j+width<H)sum=sum+tmp[(j+width)*W+i];
                if(j>width)sum=sum+tmp[(j-width-1)*W+i]*-1;
                if(j>=0)out[j*W+i]=out[j*W+i]+sum*(.03/(width*2+1));
            }
        }
    }
    printf("P6\n%d %d\n255\n",W,H);
    for(int j=0;j<H;++j)for(int i=0;i<W;++i){
        double b=hypot(i-W*.5,j-H*.5)*23/W;
        double stars=b>3.2 ? pow(hash2(i,j),850)*1.5:0;
        RGB p=pixels[j*W+i]+(out[j*W+i]+pixels[j*W+i]*-1)*(.07+.93*smooth((b-2.1)/.78))+RGB{.5,.79,1}*stars;
        for(double c:{p.r,p.g,p.b})putchar(int(255*sqrt(1-exp(-max(0.,c)))));
    }
}
