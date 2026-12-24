export interface LoginResponseDto {
  accessToken: string;
}

export interface AccessTokenDto {
  accessToken: string;
}

export interface MoodleSsoResponseDto extends AccessTokenDto {
  redirectPath: string;
}

export interface RefreshTokenDto {
  refreshToken?: string;
}
