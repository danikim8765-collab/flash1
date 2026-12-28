/** Filmic curve shared by the composite pass and by the direct-to-canvas 'low' path. */
export const FILMIC_GLSL = /* glsl */ `
// Linear mid section, soft toe and shoulder (piecewise curve after H. Uchimura, CEDEC 2017).
vec3 flashCurve( vec3 x ) {
	const float P = 1.0, a = 1.06, m = 0.22, l = 0.36, c = 1.28;
	const float l0 = ( P - m ) * l / a;
	const float S0 = m + l0, S1 = m + a * l0, C2 = a * P / ( P - S1 ), CP = - C2 / P;
	vec3 w0 = 1.0 - smoothstep( vec3( 0.0 ), vec3( m ), x );
	vec3 w2 = step( vec3( m + l0 ), x );
	vec3 w1 = 1.0 - w0 - w2;
	vec3 T = m * pow( max( x, 0.0 ) / m, vec3( c ) );
	vec3 S = P - ( P - S1 ) * exp( CP * ( x - S0 ) );
	vec3 L = m + a * ( x - m );
	return T * w0 + L * w1 + S * w2;
}
vec3 flashFilmic( vec3 c ) {
	// a little cross-talk so very bright colours roll off to white instead of clipping to a primary
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( c, vec3( l ), clamp( l * 0.10 - 0.05, 0.0, 0.55 ) );
	return clamp( flashCurve( c ), 0.0, 1.0 );
}
`;
